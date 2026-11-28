# PO Manager – PEP Brands FDE Technical Assignment

**Candidate:** Anurag Kumar  
**Admission Number:** 22JE0149  
**Institute:** IIT (ISM) Dhanbad

| Resource | Link |
|---|---|
| Live Application | [PO Manager](https://two2je0149-mcaffeine-fde.onrender.com/) |
| GitHub Repository | [22je0149_mCaffeine_FDE](https://github.com/anuraggupta9/22je0149_mCaffeine_FDE) |
| Claude AI Session 1 | [Development Conversation 1](https://claude.ai/chat/7dcce639-a9a8-458e-b499-b72e3ab40662) |
| Claude AI Session 2 | [Development Conversation 2](https://claude.ai/chat/8c439dd3-1b59-47d4-b7aa-0ccc0d8d6a54) |

---

## 1. Project Overview

PO Manager is a web-based Purchase Order (PO) management and approval system developed for the PEP Brands Forward Deployed Engineer (FDE) technical assignment.

The application replaces the traditional inbox-and-spreadsheet-based PO process with a centralized platform where employees can create, manage and submit purchase orders, while authorized approvers can review, approve or reject them.

### Key Features

- Authentication using Supabase Auth.
- Role-based access control.
- Purchase order creation, editing and submission.
- Approval and rejection workflow.
- Prevention of self-approval.
- Purchase order history and audit logging.
- Role-based Approval Workflow dashboard.
- Centralized PostgreSQL database.
- Docker-based deployment on Render.

## 2. Application Screenshots

The following screenshots demonstrate the application's major features and user workflows.


### 2.1 Login Page

<!-- PASTE LOGIN SCREENSHOT HERE --><img width="538" height="831" alt="image" src="https://github.com/user-attachments/assets/2326fa7c-7703-4d66-8751-39c09521f7cc" />

![Login Page](screenshots/login.png)

### 2.2 Employee Dashboard

<!-- PASTE EMPLOYEE DASHBOARD SCREENSHOT HERE --><img width="1898" height="819" alt="image" src="https://github.com/user-attachments/assets/6b01a009-cf6c-4fd5-93db-20090a3bf718" />

![Employee Dashboard](screenshots/employee-dashboard.png)

### 2.3 Create Purchase Order

<!-- PASTE CREATE PO SCREENSHOT HERE --><img width="1873" height="956" alt="image" src="https://github.com/user-attachments/assets/145169e4-7f2e-4eb2-9f6b-4e42823c5134" />

![Create Purchase Order](screenshots/create-po.png)

### 2.4 Approver Dashboard

<!-- PASTE APPROVER DASHBOARD SCREENSHOT HERE --><img width="1894" height="888" alt="image" src="https://github.com/user-attachments/assets/8f085180-4388-4a94-a00f-efdc13527c03" />

![Approver Dashboard](screenshots/approver-dashboard.png)

### 2.5 Approval Workflow

<!-- PASTE APPROVAL WORKFLOW SCREENSHOT HERE --><img width="1884" height="813" alt="image" src="https://github.com/user-attachments/assets/9dd6136c-cd0d-4656-b686-b8ca80975e0d" />

![Approval Workflow](screenshots/approval-workflow.png)

### 2.6 Purchase Order Details and History

<!-- PASTE PO HISTORY SCREENSHOT HERE --><img width="1858" height="982" alt="Screenshot 2026-11-28 214311" src="https://github.com/user-attachments/assets/15822a88-3a36-455a-b640-656545da5bcc" />

![Purchase Order History](screenshots/po-history.png)

---

## 3. Technology Stack

| Component | Technology |
|---|---|
| Frontend | React.js, Vite |
| Backend | Python, FastAPI |
| Authentication | Supabase Auth |
| Database | Supabase PostgreSQL |
| ORM | SQLAlchemy 2.0 |
| Validation | Pydantic |
| Migrations | Alembic |
| API | REST API |
| Containerization | Docker |
| Deployment | Render |

## 4. System Architecture

The application follows a client-server architecture with a React frontend and FastAPI backend.

```mermaid
flowchart TD
    A[User / Browser] --> B[React Frontend]
    B --> C[Supabase Auth]
    B --> D[FastAPI Backend]
    D --> E[JWT Verification]
    E --> F[Authorization and Business Logic]
    F --> G[SQLAlchemy ORM]
    G --> H[Supabase PostgreSQL]
    H --> I[Users]
    H --> J[Purchase Orders]
    H --> K[Line Items]
    H --> L[Approvals and Audit Logs]
```

### Request Journey

1. The user accesses the application through the browser.
2. Supabase Auth authenticates the user.
3. The frontend obtains an access token.
4. The frontend sends an authenticated API request to FastAPI.
5. FastAPI verifies the JWT and identifies the current user.
6. The backend checks role permissions, ownership and workflow rules.
7. SQLAlchemy interacts with Supabase PostgreSQL.
8. The backend returns the response to the frontend.
9. Relevant workflow activities are recorded in the audit history.

## 5. Authentication and Role-Based Access Control

Supabase Auth handles authentication and password management, while custom authorization logic is implemented inside FastAPI.

### Application Roles

| Role | Permissions |
|---|---|
| Creator / Employee | Create, view, edit and submit own POs |
| Approver | View submitted POs and approve or reject them |
| Creator + Approver | Both roles, but cannot approve their own POs |

### Security Rules

- Unauthenticated requests are rejected.
- Only authorized approvers can approve or reject POs.
- Nobody can approve or reject their own PO.
- Creators can access only their own POs.
- Creators can edit POs only in DRAFT or REJECTED status.
- SUBMITTED and APPROVED POs are locked for editing.
- Rejection requires a reason.
- Only SUBMITTED POs can be approved or rejected.
- Every important workflow action is recorded.

### HTTP Status Codes

| Status | Meaning |
|---|---|
| 401 | Missing or invalid authentication |
| 403 | Insufficient permissions |
| 404 | Resource does not exist or is inaccessible |
| 409 | Invalid state transition or conflict |

Authorization is enforced by backend authentication dependencies and purchase-order business logic, not merely by hiding frontend buttons.

## 6. Purchase Order Approval Workflow

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> SUBMITTED: Submit
    SUBMITTED --> APPROVED: Approve
    SUBMITTED --> REJECTED: Reject with reason
    REJECTED --> SUBMITTED: Edit and Resubmit
    APPROVED --> [*]
```

- **DRAFT:** Creator creates and edits the PO.
- **SUBMITTED:** PO is sent for approval and becomes locked.
- **APPROVED:** Authorized approver approves the PO. Final state.
- **REJECTED:** Approver rejects the PO with a mandatory reason. Creator can edit and resubmit the same PO.

## 7. Purchase Order History and Audit Trail

The application uses the `audit_logs` and `approvals` tables to maintain the purchase order activity history.

The PO Details page displays the chronological lifecycle of a purchase order:

- Creation.
- Submission.
- Rejection and rejection reason.
- Edits and resubmission.
- Final approval.

Each history entry records the actor, action, timestamp and associated comments where available.

Historical records are preserved rather than overwritten during subsequent workflow operations.

## 8. Database Design

The application uses Supabase PostgreSQL.

| Table | Purpose |
|---|---|
| `users` | User profiles and application roles |
| `purchase_orders` | PO header information and status |
| `line_items` | Products, quantities and prices |
| `approvals` | Approval and rejection records |
| `audit_logs` | Chronological activity history |

SQLAlchemy 2.0 handles database interactions, and Alembic manages schema migrations.

UUIDs are used for primary identifiers.

## 9. PDF Processing and Validation

The assignment specifies two levels of digital PDF processing.

**Level 1 – Header Extraction**

- PO number.
- PO date.
- Vendor name.
- PO total.
- Editable review form.
- Extraction method identification.

**Level 2 – Line Item Extraction**

- SKU.
- Product description.
- Quantity.
- Unit price.
- Line total.
- Editable line-item table.

### Required Validation Rules

1. Required fields must be present.
2. Quantity and unit price must be positive.
3. Quantity × unit price must match the line total within ₹1.
4. Sum of line totals must match the PO total within ₹1.
5. Duplicate PO numbers must be rejected using a database-level unique constraint.

Unreadable PDFs and scanned documents should be identified and handled through manual entry rather than unreliable automatic extraction.

**Implemented PDF level:** [Specify completed level: L1 / L2 / Not implemented]

### OCR – Future Enhancement

OCR (Optical Character Recognition) can be added to support scanned purchase orders by converting PDF pages into images, extracting text and passing the resulting fields through the same validation process.

## 10. Health Check and Error Handling

The backend provides centralized error handling so users receive appropriate error responses instead of internal stack traces.

Application errors are logged for debugging.

**Health endpoint:** `GET /health`

The endpoint should return a successful response only when the application is running and can connect to the database.

## 11. Deployment

**Live URL:** https://two2je0149-mcaffeine-fde.onrender.com/

The application is deployed on Render using Docker.

The Docker deployment packages the frontend and backend runtime requirements into a container. Application configuration and secrets are supplied through environment variables.

Supabase PostgreSQL provides centralized persistent database storage.

## 12. Demo Credentials

The following account is provided for assignment evaluation.

| Field | Value |
|---|---|
| Role | Approver |
| Email | 22je0149@iitism.ac.in |
| Password | 123456 |

**Note:** This is a dedicated demo account. These publicly documented credentials should only be used for evaluation. Rotate the password after evaluation.

**Additional required test accounts:**

| User | Role | Credentials |
|---|---|---|
| creator1 | Creator | Add configured credentials |
| creator2 | Creator | Add configured credentials |
| approver1 | Approver | Add configured credentials |
| lead1 | Creator + Approver | Add configured credentials |

## 13. Local Setup Instructions

### Prerequisites

- Python 3.12+
- Node.js 22+
- npm
- Git
- Supabase project

### Step 1: Clone Repository

```bash
git clone https://github.com/anuraggupta9/22je0149_mCaffeine_FDE.git

cd 22je0149_mCaffeine_FDE
```

### Step 2: Configure Environment Variables

Configure backend and frontend environment variables using the respective `.env.example` files.

Required configuration includes:

- Supabase project URL.
- Supabase public/anonymous key.
- Database connection URL.
- Other backend secrets required by the application.

Never commit actual credentials or secret keys.

### Step 3: Start Backend

```bash
cd backend

python -m venv .venv
```

Activate the virtual environment.

**Windows:**

```bash
.venv\Scripts\activate
```

**Linux / macOS:**

```bash
source .venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Start the backend:

```bash
uvicorn app.main:app --reload
```

### Step 4: Start Frontend

Open another terminal:

```bash
cd frontend

npm install

npm run dev
```

Configure the frontend API URL to point to the local backend.

### Step 5: Docker

Build:

```bash
docker build -t po-manager .
```

Run:

```bash
docker run -p 3000:80 --env-file .env po-manager
```

Configure all required environment variables before starting the container.

## 14. AI Development Transcript

AI tools were used during development for problem breakdown, architecture planning, implementation assistance, debugging and refinement.

### Claude AI Development Sessions

**Session 1 – Development**

[Open Claude Conversation 1](https://claude.ai/chat/7dcce639-a9a8-458e-b499-b72e3ab40662)

**Session 2 – Development and Implementation**

[Open Claude Conversation 2](https://claude.ai/chat/8c439dd3-1b59-47d4-b7aa-0ccc0d8d6a54)

### How AI Was Used

- Understanding and breaking down assignment requirements.
- Planning backend architecture and database models.
- Implementing authentication and role-based access control.
- Developing purchase order management and approval workflows.
- Debugging API integration and deployment issues.
- Improving frontend and backend integration.

AI-generated suggestions were reviewed, tested and modified during implementation to ensure they aligned with the application requirements.

### Conversation Exports

Unedited AI conversation exports should also be included in the repository:

```text
ai-session/
├── session-1/
└── session-2/
```

Both development sessions are provided for transparency.

## 15. Known Limitations and Future Improvements

- OCR support for scanned purchase orders.
- Improved PDF parsing for different vendor templates.
- Automated email notifications for approval decisions.
- More comprehensive automated tests for authorization and workflow transitions.
- Improved monitoring and structured application logging.
- Advanced reporting and analytics.
- Support for additional vendor document formats.

---

**Developed by Anurag Kumar**  
IIT (ISM) Dhanbad | Admission Number: 22JE0149

**PEP Brands – Enterprise Engineering FDE Technical Assignment**  
**Brands: mCaffeine and HYPHEN**
