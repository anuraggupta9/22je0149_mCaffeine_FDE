import logging
from datetime import date, datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import or_, select, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.core.security import (
    get_current_user,
    get_supabase_client,
    require_roles,
)
from app.db.session import get_db
from app.models.user import User
from app.models.purchase_order import PurchaseOrder
from app.models.line_item import LineItem
from app.models.approval import Approval
from app.models.audit_log import AuditLog
from app.models.enums import ApprovalStatus, PurchaseOrderStatus, UserRole

logger = logging.getLogger(__name__)


router = APIRouter(
    prefix="/purchase-orders",
    tags=["Purchase Orders"],
)

MONEY_PLACES = Decimal("0.01")
SIGNED_URL_SECONDS = 300  # PDF links expire after 5 minutes

# Roles that may view any PO (not just their own).
REVIEWER_ROLES = {UserRole.APPROVER.value, UserRole.ADMIN.value}
EDITABLE_STATUSES = {
    PurchaseOrderStatus.DRAFT.value,
    PurchaseOrderStatus.REJECTED.value,
}
QUANTITY_PLACES = Decimal("0.001")


# ============================================================
# Utility functions
# ============================================================

def money(value: Decimal) -> Decimal:
    return value.quantize(
        MONEY_PLACES,
        rounding=ROUND_HALF_UP,
    )


def calculate_totals(
    items: list,
    tax: Decimal,
):
    calculated_items = []
    subtotal = Decimal("0.00")

    for item in items:
        description = item.description.strip()

        if not description:
            raise HTTPException(
                status_code=422,
                detail="Line item description cannot be empty",
            )

        line_total = money(item.quantity * item.unit_price)
        subtotal += line_total

        calculated_items.append(
            {
                "description": description,
                "quantity": item.quantity.quantize(QUANTITY_PLACES),
                "unit_price": money(item.unit_price),
                "line_total": line_total,
            }
        )

    subtotal = money(subtotal)
    tax = money(tax)
    total = money(subtotal + tax)

    return calculated_items, subtotal, tax, total


def write_audit_log(
    db: Session,
    user_id: int,
    po_id: int | None,
    action: str,
    details: dict | None = None,
):
    db.add(
        AuditLog(
            user_id=user_id,
            purchase_order_id=po_id,
            action=action,
            details=details or {},
        )
    )


def get_po_or_404(
    db: Session,
    po_id: int,
) -> PurchaseOrder:
    po = db.scalar(
        select(PurchaseOrder)
        .options(
            selectinload(PurchaseOrder.line_items),
            selectinload(PurchaseOrder.approvals).selectinload(Approval.approver),
        )
        .where(PurchaseOrder.id == po_id)
    )

    if po is None:
        raise HTTPException(
            status_code=404,
            detail="Purchase order not found",
        )

    return po


def ensure_creator(
    po: PurchaseOrder,
    user: User,
):
    if po.creator_id != user.id:
        raise HTTPException(
            status_code=403,
            detail="You can only modify your own purchase orders",
        )


def ensure_can_view(
    po: PurchaseOrder,
    user: User,
):
    if po.creator_id != user.id and user.role not in REVIEWER_ROLES:
        raise HTTPException(
            status_code=403,
            detail="You cannot access this purchase order",
        )


def ensure_draft(po: PurchaseOrder):
    if po.status != PurchaseOrderStatus.DRAFT.value:
        raise HTTPException(
            status_code=400,
            detail="Only draft purchase orders can be deleted",
        )


def ensure_editable(po: PurchaseOrder):
    if po.status not in EDITABLE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=(
                "Purchase orders in "
                f"{po.status} status are locked and cannot be edited"
            ),
        )


def ensure_submittable(po: PurchaseOrder):
    if po.status not in EDITABLE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=(
                "Only draft or rejected purchase orders can be submitted "
                f"(current status: {po.status})"
            ),
        )


def get_latest_rejection_info(po: PurchaseOrder) -> dict:
    sorted_approvals = sorted(
        po.approvals or [],
        key=lambda a: (
            a.created_at or datetime.min.replace(tzinfo=timezone.utc),
            a.id or 0,
        ),
        reverse=True,
    )
    latest_rejection = next(
        (
            a
            for a in sorted_approvals
            if (a.decision or "").upper() == ApprovalStatus.REJECTED.value
        ),
        None,
    )

    if latest_rejection is None:
        return {
            "rejection_reason": None,
            "rejected_by_name": None,
            "rejected_by_email": None,
            "rejected_at": None,
        }

    approver = latest_rejection.approver
    return {
        "rejection_reason": latest_rejection.comments,
        "rejected_by_name": (
            (approver.full_name or approver.email) if approver else None
        ),
        "rejected_by_email": approver.email if approver else None,
        "rejected_at": latest_rejection.created_at,
    }


def validate_for_submission(po: PurchaseOrder) -> list[str]:
    """Deterministic checks a PO must pass before it can be submitted."""
    errors: list[str] = []

    if not (po.po_number or "").strip():
        errors.append("PO number is required")

    if not (po.vendor_name or "").strip():
        errors.append("Vendor name is required")

    currency = (po.currency or "").strip()
    if len(currency) != 3 or not currency.isalpha():
        errors.append("Currency must be a 3-letter code such as INR or USD")

    if (
        po.issue_date
        and po.delivery_date
        and po.delivery_date < po.issue_date
    ):
        errors.append("Delivery date cannot be earlier than issue date")

    if not po.line_items:
        errors.append("At least one line item is required")

    calculated_subtotal = Decimal("0.00")

    for index, item in enumerate(po.line_items, start=1):
        if not (item.description or "").strip():
            errors.append(f"Line {index}: description is required")

        if item.quantity is None or item.quantity <= 0:
            errors.append(f"Line {index}: quantity must be greater than 0")
            continue

        if item.unit_price is None or item.unit_price < 0:
            errors.append(f"Line {index}: unit price cannot be negative")
            continue

        expected_line_total = money(item.quantity * item.unit_price)

        if item.line_total is None or money(item.line_total) != expected_line_total:
            errors.append(f"Line {index}: line total does not match quantity x unit price")

        calculated_subtotal += expected_line_total

    subtotal = money(po.subtotal or Decimal("0"))
    tax = money(po.tax_amount or Decimal("0"))
    total = money(po.total_amount or Decimal("0"))

    if po.line_items and money(calculated_subtotal) != subtotal:
        errors.append("Subtotal does not match the line items")

    if tax < 0:
        errors.append("Tax amount cannot be negative")

    if money(subtotal + tax) != total:
        errors.append("Total does not equal subtotal + tax")

    if total <= 0:
        errors.append("Total amount must be greater than 0")

    return errors




def build_po_history(db: Session, po: PurchaseOrder) -> list[dict]:
    """Combine audit events and approval rows into one chronological timeline."""
    logs = db.scalars(
        select(AuditLog)
        .where(AuditLog.purchase_order_id == po.id)
        .order_by(AuditLog.created_at.asc(), AuditLog.id.asc())
    ).all()

    user_ids = {log.user_id for log in logs if log.user_id is not None}
    if po.creator_id is not None:
        user_ids.add(po.creator_id)
    for approval in po.approvals or []:
        if approval.approver_id is not None:
            user_ids.add(approval.approver_id)
    users_by_id = {}
    if user_ids:
        users_by_id = {u.id: u for u in db.scalars(select(User).where(User.id.in_(user_ids))).all()}

    labels = {
        "purchase_order_created": "Created",
        "purchase_order_updated": "Edited",
        "purchase_order_submitted": "Submitted for approval",
        "purchase_order_resubmitted": "Resubmitted for approval",
        "purchase_order_approved": "Approved",
        "purchase_order_rejected": "Rejected",
        "purchase_order_deleted": "Deleted",
    }
    entries = []
    decision_logs = []
    used_decision_log_ids = set()

    for log in logs:
        details = log.details or {}
        normalized_action = (log.action or "").lower()
        actor = users_by_id.get(log.user_id) if log.user_id is not None else None
        actor_name = (((actor.full_name or "").strip() or actor.email) if actor else None)
        actor_name = actor_name or details.get("approver_name") or details.get("approver_email") or "System"
        actor_email = actor.email if actor else details.get("approver_email")
        comments = None
        if normalized_action in ("purchase_order_rejected", "purchase_order_approved"):
            comments = details.get("remark") or details.get("comments")
            decision_logs.append((log, normalized_action, details.get("approver_id") or log.user_id))
        elif normalized_action == "purchase_order_updated":
            fields = details.get("updated_fields") or []
            if fields:
                comments = "Updated fields: " + ", ".join(fields)
        elif normalized_action in ("purchase_order_submitted", "purchase_order_resubmitted"):
            old = details.get("from_status")
            new = details.get("to_status")
            if old and new:
                comments = f"Status changed from {old} to {new}"
        elif normalized_action == "purchase_order_created":
            comments = f"Purchase order {details.get('po_number') or po.po_number} created"

        entries.append({
            "id": f"audit-{log.id}", "source": "audit_log", "action": normalized_action,
            "action_label": labels.get(normalized_action, normalized_action.replace("_", " ").capitalize()),
            "actor_id": log.user_id, "actor_name": actor_name, "actor_email": actor_email,
            "comments": comments, "created_at": log.created_at,
        })

    # Approval rows are the source of truth for decisions if no matching audit event exists.
    for approval in po.approvals or []:
        decision = (approval.decision or "").lower()
        action = f"purchase_order_{decision}"
        matching_log = None
        for log, logged_action, logged_actor_id in decision_logs:
            if log.id in used_decision_log_ids or logged_action != action or logged_actor_id != approval.approver_id:
                continue
            log_time = log.created_at
            approval_time = approval.created_at
            if log_time is None or approval_time is None:
                if log_time is approval_time:
                    matching_log = log
                    break
                continue
            # Audit and approval rows are written in the same transaction.
            # A small tolerance handles database timestamp precision differences.
            if abs((log_time - approval_time).total_seconds()) <= 5:
                matching_log = log
                break
        if matching_log is not None:
            used_decision_log_ids.add(matching_log.id)
            continue
        approver = approval.approver or users_by_id.get(approval.approver_id)
        entries.append({
            "id": f"approval-{approval.id}", "source": "approval", "action": action,
            "action_label": labels.get(action, decision.capitalize() or "Decision"),
            "actor_id": approval.approver_id,
            "actor_name": (((approver.full_name or "").strip() or approver.email) if approver else f"Approver #{approval.approver_id}"),
            "actor_email": approver.email if approver else None,
            "comments": approval.comments, "created_at": approval.created_at,
        })

    # Legacy PO fallback for records created before creation audit events existed.
    if not any(item["action"] == "purchase_order_created" for item in entries):
        creator = users_by_id.get(po.creator_id)
        entries.append({
            "id": f"created-{po.id}", "source": "purchase_order",
            "action": "purchase_order_created", "action_label": "Created",
            "actor_id": po.creator_id,
            "actor_name": (((creator.full_name or "").strip() or creator.email) if creator else f"User #{po.creator_id}"),
            "actor_email": creator.email if creator else None,
            "comments": f"Purchase order {po.po_number} created", "created_at": po.created_at,
        })

    entries.sort(key=lambda item: (item["created_at"] or datetime.min.replace(tzinfo=timezone.utc), item["id"]))
    return entries


def serialize_po(
    po: PurchaseOrder,
    creator: User | None = None,
    history: list[dict] | None = None,
) -> dict:
    rejection_info = get_latest_rejection_info(po)
    sorted_approvals = sorted(
        po.approvals or [],
        key=lambda a: (
            a.created_at or datetime.min.replace(tzinfo=timezone.utc),
            a.id or 0,
        ),
    )

    payload = {
        "id": po.id,
        "creator_email": creator.email if creator else None,
        "creator_name": creator.full_name if creator else None,
        "po_number": po.po_number,
        "vendor_name": po.vendor_name,
        "vendor_address": po.vendor_address,
        "buyer_name": po.buyer_name,
        "issue_date": po.issue_date,
        "delivery_date": po.delivery_date,
        "currency": po.currency,
        "subtotal": po.subtotal,
        "tax_amount": po.tax_amount,
        "total_amount": po.total_amount,
        "status": po.status,
        "document_path": po.document_path,
        "creator_id": po.creator_id,
        "created_at": po.created_at,
        "updated_at": po.updated_at,
        **rejection_info,
        "line_items": [
            {
                "id": item.id,
                "description": item.description,
                "quantity": item.quantity,
                "unit_price": item.unit_price,
                "line_total": item.line_total,
            }
            for item in po.line_items
        ],
        "approvals": [
            {
                "id": approval.id,
                "approver_id": approval.approver_id,
                "approver_name": (
                    (approval.approver.full_name or approval.approver.email)
                    if approval.approver
                    else None
                ),
                "approver_email": (
                    approval.approver.email if approval.approver else None
                ),
                "decision": approval.decision,
                "comments": approval.comments,
                "created_at": approval.created_at,
            }
            for approval in sorted_approvals
        ],
    }

    if history is not None:
        payload["history"] = history
    return payload


# ============================================================
# Request models
# ============================================================

class LineItemInput(BaseModel):
    description: str = Field(min_length=1, max_length=500)
    quantity: Decimal = Field(
        gt=0,
        max_digits=15,
        decimal_places=3,
    )
    unit_price: Decimal = Field(
        ge=0,
        max_digits=15,
        decimal_places=2,
    )


class PurchaseOrderCreate(BaseModel):
    po_number: str = Field(min_length=1, max_length=100)
    vendor_name: str = Field(min_length=1, max_length=255)
    vendor_address: str | None = None
    buyer_name: str | None = Field(default=None, max_length=255)
    issue_date: date | None = None
    delivery_date: date | None = None
    currency: str = Field(default="INR", min_length=3, max_length=10)
    tax_amount: Decimal = Field(
        default=Decimal("0.00"),
        ge=0,
        max_digits=15,
        decimal_places=2,
    )
    document_path: str | None = Field(default=None, max_length=500)
    line_items: list[LineItemInput] = Field(min_length=1)

    @field_validator("po_number", "vendor_name")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        value = value.strip()

        if not value:
            raise ValueError("This field cannot be empty")

        return value

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        return value.strip().upper()


class PurchaseOrderUpdate(BaseModel):
    vendor_name: str | None = Field(
        default=None,
        min_length=1,
        max_length=255,
    )
    vendor_address: str | None = None
    buyer_name: str | None = Field(default=None, max_length=255)
    issue_date: date | None = None
    delivery_date: date | None = None
    currency: str | None = Field(
        default=None,
        min_length=3,
        max_length=10,
    )
    tax_amount: Decimal | None = Field(
        default=None,
        ge=0,
        max_digits=15,
        decimal_places=2,
    )
    line_items: list[LineItemInput] | None = Field(
        default=None,
        min_length=1,
    )

    @field_validator("vendor_name")
    @classmethod
    def strip_vendor_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Vendor name cannot be empty")
        return cleaned


# ============================================================
# 1. Create purchase order
# ============================================================

@router.post(
    "/",
    status_code=status.HTTP_201_CREATED,
)
def create_purchase_order(
    payload: PurchaseOrderCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    existing = db.scalar(
        select(PurchaseOrder.id).where(
            PurchaseOrder.po_number == payload.po_number
        )
    )

    if existing is not None:
        raise HTTPException(
            status_code=409,
            detail="Purchase order number already exists",
        )

    if (
        payload.issue_date
        and payload.delivery_date
        and payload.delivery_date < payload.issue_date
    ):
        raise HTTPException(
            status_code=422,
            detail="Delivery date cannot be earlier than issue date",
        )

    items, subtotal, tax, total = calculate_totals(
        payload.line_items,
        payload.tax_amount,
    )

    po = PurchaseOrder(
        po_number=payload.po_number,
        vendor_name=payload.vendor_name,
        vendor_address=payload.vendor_address,
        buyer_name=payload.buyer_name,
        issue_date=payload.issue_date,
        delivery_date=payload.delivery_date,
        currency=payload.currency,
        subtotal=subtotal,
        tax_amount=tax,
        total_amount=total,
        status=PurchaseOrderStatus.DRAFT.value,
        document_path=payload.document_path,
        creator_id=current_user.id,
    )

    po.line_items = [
        LineItem(**item)
        for item in items
    ]

    db.add(po)

    try:
        db.flush()

        write_audit_log(
            db,
            current_user.id,
            po.id,
            "purchase_order_created",
            {
                "po_number": po.po_number,
                "total_amount": str(total),
            },
        )

        db.commit()
        return serialize_po(get_po_or_404(db, po.id))

    except IntegrityError:
        db.rollback()

        raise HTTPException(
            status_code=409,
            detail="Purchase order number already exists",
        )


# ============================================================
# 2. List purchase orders
# ============================================================

@router.get("/")
def list_purchase_orders(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    po_status: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = (
        select(PurchaseOrder)
        .options(
            selectinload(PurchaseOrder.approvals).selectinload(Approval.approver)
        )
        .where(PurchaseOrder.creator_id == current_user.id)
    )

    count_query = select(func.count(PurchaseOrder.id)).where(
        PurchaseOrder.creator_id == current_user.id
    )

    if po_status:
        allowed_statuses = {
            item.value for item in PurchaseOrderStatus
        }

        if po_status not in allowed_statuses:
            raise HTTPException(
                status_code=422,
                detail="Invalid purchase order status",
            )

        query = query.where(PurchaseOrder.status == po_status)
        count_query = count_query.where(
            PurchaseOrder.status == po_status
        )

    if search:
        term = f"%{search.strip()}%"

        condition = or_(
            PurchaseOrder.po_number.ilike(term),
            PurchaseOrder.vendor_name.ilike(term),
        )

        query = query.where(condition)
        count_query = count_query.where(condition)

    total_count = db.scalar(count_query) or 0

    records = db.scalars(
        query.order_by(PurchaseOrder.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return {
        "items": [
            {
                "id": po.id,
                "po_number": po.po_number,
                "vendor_name": po.vendor_name,
                "issue_date": po.issue_date,
                "total_amount": po.total_amount,
                "currency": po.currency,
                "status": po.status,
                "created_at": po.created_at,
                "updated_at": po.updated_at,
                **get_latest_rejection_info(po),
            }
            for po in records
        ],
        "page": page,
        "page_size": page_size,
        "total": total_count,
        "pages": (total_count + page_size - 1) // page_size,
    }


# ============================================================
# 3. Approval queue (single approval stage)
# Keep this before /{po_id} to avoid route conflicts.
# ============================================================

@router.get("/approval-queue")
def get_approval_queue(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.APPROVER)),
):
    rows = db.execute(
        select(PurchaseOrder, User)
        .join(User, User.id == PurchaseOrder.creator_id)
        .options(
            selectinload(PurchaseOrder.line_items),
            selectinload(PurchaseOrder.approvals).selectinload(Approval.approver),
        )
        .where(
            PurchaseOrder.status == PurchaseOrderStatus.PENDING_APPROVAL.value,
            # Approvers never see (or decide) their own POs.
            PurchaseOrder.creator_id != current_user.id,
        )
        .order_by(PurchaseOrder.updated_at.asc())
    ).all()

    items = [serialize_po(po, creator) for po, creator in rows]

    return {
        "items": items,
        "total": len(items),
    }


# ============================================================
# 4. Get purchase order details
# ============================================================

@router.get("/{po_id}")
def get_purchase_order(
    po_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    po = get_po_or_404(db, po_id)
    ensure_can_view(po, current_user)

    return serialize_po(
        po,
        db.get(User, po.creator_id),
        history=build_po_history(db, po),
    )


@router.get("/{po_id}/history")
def get_purchase_order_history(
    po_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    po = get_po_or_404(db, po_id)
    ensure_can_view(po, current_user)
    return {
        "purchase_order_id": po.id,
        "po_number": po.po_number,
        "history": build_po_history(db, po),
    }


# ============================================================
# 4b. Short-lived link to the original PDF
# ============================================================

@router.get("/{po_id}/document-url")
def get_document_url(
    po_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    po = db.get(PurchaseOrder, po_id)

    if po is None:
        raise HTTPException(status_code=404, detail="Purchase order not found")

    ensure_can_view(po, current_user)

    if not po.document_path:
        raise HTTPException(
            status_code=404,
            detail="No PDF is attached to this purchase order",
        )

    settings = get_settings()

    try:
        result = (
            get_supabase_client()
            .storage.from_(settings.supabase_storage_bucket)
            .create_signed_url(po.document_path, SIGNED_URL_SECONDS)
        )
    except Exception as exc:
        logger.error(
            "Signed URL failed for PO %s: %s: %s",
            po.id,
            type(exc).__name__,
            exc,
        )
        raise HTTPException(
            status_code=502,
            detail="Unable to load the PDF from document storage",
        )

    url = result.get("signedURL") or result.get("signedUrl")

    if not url:
        logger.error("Signed URL response had no URL for PO %s", po.id)
        raise HTTPException(
            status_code=502,
            detail="Unable to load the PDF from document storage",
        )

    # Older storage clients return a relative path.
    if url.startswith("/"):
        url = f"{settings.supabase_url}/storage/v1{url}"

    return {
        "url": url,
        "expires_in": SIGNED_URL_SECONDS,
    }


# ============================================================
# 5. Update draft or rejected purchase order
# ============================================================

@router.patch("/{po_id}")
def update_purchase_order(
    po_id: int,
    payload: PurchaseOrderUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    po = db.scalar(
        select(PurchaseOrder)
        .options(selectinload(PurchaseOrder.line_items))
        .where(PurchaseOrder.id == po_id)
        .with_for_update()
    )

    if po is None:
        raise HTTPException(status_code=404, detail="Purchase order not found")

    ensure_creator(po, current_user)
    ensure_editable(po)

    changes = payload.model_dump(exclude_unset=True)

    new_issue_date = changes.get("issue_date", po.issue_date)
    new_delivery_date = changes.get("delivery_date", po.delivery_date)

    if (
        new_issue_date
        and new_delivery_date
        and new_delivery_date < new_issue_date
    ):
        raise HTTPException(
            status_code=422,
            detail="Delivery date cannot be earlier than issue date",
        )

    line_items = changes.pop("line_items", None)
    tax = changes.pop("tax_amount", po.tax_amount)

    for field, value in changes.items():
        setattr(po, field, value)

    if "currency" in changes and changes["currency"] is not None:
        po.currency = changes["currency"].strip().upper()

    if line_items is not None:
        items, subtotal, tax, total = calculate_totals(
            line_items,
            tax,
        )

        po.line_items.clear()
        po.line_items.extend(
            LineItem(**item)
            for item in items
        )

        po.subtotal = subtotal
        po.tax_amount = tax
        po.total_amount = total

    else:
        po.tax_amount = money(tax)
        po.total_amount = money(
            po.subtotal + po.tax_amount
        )

    po.updated_at = datetime.now(timezone.utc)

    write_audit_log(
        db,
        current_user.id,
        po.id,
        "purchase_order_updated",
        {
            "po_number": po.po_number,
            "status": po.status,
            "total_amount": str(po.total_amount),
            "updated_fields": list(payload.model_fields_set),
        },
    )

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise

    return serialize_po(get_po_or_404(db, po.id), db.get(User, po.creator_id))


# ============================================================
# 6. Delete draft purchase order
# ============================================================

@router.delete("/{po_id}")
def delete_purchase_order(
    po_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    po = db.scalar(
        select(PurchaseOrder)
        .where(PurchaseOrder.id == po_id)
        .with_for_update()
    )

    if po is None:
        raise HTTPException(status_code=404, detail="Purchase order not found")

    ensure_creator(po, current_user)
    ensure_draft(po)

    write_audit_log(
        db,
        current_user.id,
        po.id,
        "purchase_order_deleted",
        {"po_number": po.po_number},
    )

    db.delete(po)
    db.commit()

    return {
        "message": "Purchase order deleted successfully"
    }


# ============================================================
# 7. Submit or resubmit purchase order for approval
# ============================================================

@router.post("/{po_id}/submit")
def submit_purchase_order(
    po_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    po = db.scalar(
        select(PurchaseOrder)
        .options(selectinload(PurchaseOrder.line_items))
        .where(PurchaseOrder.id == po_id)
        .with_for_update()
    )

    if po is None:
        raise HTTPException(status_code=404, detail="Purchase order not found")

    ensure_creator(po, current_user)
    ensure_submittable(po)

    errors = validate_for_submission(po)

    if errors:
        raise HTTPException(
            status_code=422,
            detail="Cannot submit: " + "; ".join(errors),
        )

    old_status = po.status
    is_resubmission = old_status == PurchaseOrderStatus.REJECTED.value
    po.status = PurchaseOrderStatus.PENDING_APPROVAL.value
    po.updated_at = datetime.now(timezone.utc)

    action = (
        "purchase_order_resubmitted"
        if is_resubmission
        else "purchase_order_submitted"
    )

    # Status change and audit entry commit together on the same PO record.
    write_audit_log(
        db,
        current_user.id,
        po.id,
        action,
        {
            "po_number": po.po_number,
            "from_status": str(old_status),
            "to_status": str(po.status),
            "total_amount": str(po.total_amount),
            "resubmission": is_resubmission,
        },
    )

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise

    message = (
        f"Purchase order {po.po_number} resubmitted for approval"
        if is_resubmission
        else "Purchase order submitted for approval"
    )

    return {
        "message": message,
        "id": po.id,
        "status": po.status,
        "purchase_order": serialize_po(
            get_po_or_404(db, po.id),
            db.get(User, po.creator_id),
        ),
    }


# ============================================================
# 8. Approve or reject purchase order (single approval stage)
# ============================================================

class DecisionRequest(BaseModel):
    decision: Literal["approve", "reject"]
    comments: str | None = Field(default=None, max_length=2000)

    @field_validator("comments")
    @classmethod
    def strip_comments(cls, value: str | None) -> str | None:
        if value is None:
            return None

        value = value.strip()
        return value or None


@router.post("/{po_id}/decision")
def decide_purchase_order(
    po_id: int,
    payload: DecisionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.APPROVER)),
):
    if payload.decision == "reject" and not payload.comments:
        raise HTTPException(
            status_code=422,
            detail="A rejection reason is required",
        )

    try:
        # Row lock: two approvers clicking at once cannot both decide.
        po = db.scalar(
            select(PurchaseOrder)
            .where(PurchaseOrder.id == po_id)
            .with_for_update()
        )

        if po is None:
            raise HTTPException(
                status_code=404,
                detail="Purchase order not found",
            )

        if po.creator_id == current_user.id:
            raise HTTPException(
                status_code=403,
                detail="You cannot approve or reject your own purchase order",
            )

        # A decided PO is no longer pending, so repeat decisions get 409.
        if po.status != PurchaseOrderStatus.PENDING_APPROVAL.value:
            raise HTTPException(
                status_code=409,
                detail="Purchase order is not awaiting approval "
                f"(current status: {po.status})",
            )

        if payload.decision == "approve":
            approval_decision = ApprovalStatus.APPROVED.value
            new_status = PurchaseOrderStatus.APPROVED.value
        else:
            approval_decision = ApprovalStatus.REJECTED.value
            new_status = PurchaseOrderStatus.REJECTED.value

        decided_at = datetime.now(timezone.utc)
        old_status = po.status

        db.add(
            Approval(
                purchase_order_id=po.id,
                approver_id=current_user.id,
                decision=approval_decision,
                comments=payload.comments,
            )
        )

        po.status = new_status
        po.updated_at = decided_at

        write_audit_log(
            db,
            current_user.id,
            po.id,
            f"purchase_order_{approval_decision}",
            {
                "po_number": po.po_number,
                "approver_id": current_user.id,
                "approver_name": current_user.full_name,
                "approver_email": current_user.email,
                "decision": approval_decision,
                "remark": payload.comments,
                "from_status": str(old_status),
                "to_status": new_status,
                "decided_at": decided_at.isoformat(),
            },
        )

        # Approval row, status change and audit entry commit together.
        db.commit()

    except Exception:
        db.rollback()
        raise

    return {
        "message": f"Purchase order {po.po_number} {approval_decision}",
        "purchase_order_id": po.id,
        "decision": approval_decision,
        "status": new_status,
    }


# ============================================================
# 9. Get approval history
# ============================================================

@router.get("/{po_id}/approvals")
def get_approval_history(
    po_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    po = get_po_or_404(db, po_id)
    ensure_can_view(po, current_user)

    sorted_approvals = sorted(
        po.approvals or [],
        key=lambda a: (
            a.created_at or datetime.min.replace(tzinfo=timezone.utc),
            a.id or 0,
        ),
    )

    return {
        "purchase_order_id": po.id,
        "approvals": [
            {
                "id": approval.id,
                "approver_id": approval.approver_id,
                "approver_name": (
                    (approval.approver.full_name or approval.approver.email)
                    if approval.approver
                    else None
                ),
                "approver_email": (
                    approval.approver.email if approval.approver else None
                ),
                "decision": approval.decision,
                "comments": approval.comments,
                "created_at": approval.created_at,
            }
            for approval in sorted_approvals
        ],
    }
