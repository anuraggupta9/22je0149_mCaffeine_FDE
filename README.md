# PO Manager – PEP Brands FDE Technical Assignment

**Candidate:** Anurag Kumar  
**Admission Number:** 22JE0149  
**Institute:** IIT (ISM) Dhanbad

**Live Application:** https://two2je0149-mcaffeine-fde.onrender.com/  
**GitHub Repository:** https://github.com/anuraggupta9/22je0149_mCaffeine_FDE

---

## 1. Project Overview

PO Manager is a web-based Purchase Order (PO) management and approval system developed as part of the PEP Brands Forward Deployed Engineer (FDE) technical assignment.

The application replaces the traditional inbox-and-spreadsheet-based PO process with a centralized system where employees can create, manage and submit purchase orders, while authorized approvers can review, approve or reject them.

The primary objective is to reduce manual errors, prevent unauthorized approvals, maintain a complete audit trail and provide visibility into the entire purchase order lifecycle.

### Key Features

- User authentication using Supabase Auth.
- Role-based access control for Employees and Approvers.
- Purchase order creation, editing and submission.
- Approval and rejection workflow with mandatory rejection reasons.
- Prevention of self-approval.
- Purchase order history and audit logging.
- Role-based Approval Workflow dashboard.
- Centralized database using Supabase.
- Docker-based deployment on Render.

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React.js, Vite |
| Backend | Python, FastAPI |
| Authentication | Supabase Auth |
| Database | Supabase PostgreSQL |
| ORM / Migrations | SQLAlchemy, Alembic |
| API Communication | REST API |
| Web Server | Nginx |
| Process Management | Supervisor |
| Containerization | Docker |
| Deployment | Render |

## 3. System Architecture

The application follows a client-server architecture.

```mermaid
flowchart TD
    A[User / Browser] --> B[React Frontend]
    B --> C[Supabase Auth]
    B --> D[Nginx Reverse Proxy]
    D --> E[FastAPI Backend]
    E --> F[JWT Verification]
    E --> G[Authorization and Business Logic]
    G --> H[Supabase PostgreSQL]
    H --> I[PO Records]
    H --> J[Approvals]
    H --> K[Audit Logs]
```

### Request Journey

1. The user accesses the application through the browser.
2. Supabase Auth handles user authentication.
3. The frontend sends authenticated API requests to the FastAPI backend.
4. Nginx forwards API requests to the backend.
5. FastAPI validates the access token and retrieves the authenticated user.
6. The backend checks the user's role, ownership and requested operation.
7. Authorized operations are performed against Supabase PostgreSQL.
8. The backend returns the appropriate response to the frontend.

All important business and authorization rules are enforced on the backend rather than relying only on frontend visibility.

## 4. Authentication and Authorization

Supabase Auth is responsible for user authentication and password management.

After successful login, the frontend uses the issued access token when communicating with protected backend endpoints.

FastAPI verifies the JWT and retrieves the corresponding application user profile and role.

### Application Roles

| Role | Permissions |
|---|---|
| Employee / Creator | Create, view, edit and submit own purchase orders |
| Approver | View submitted purchase orders and approve or reject eligible requests |
| Creator + Approver | Both roles, but cannot approve or reject their own purchase orders |

### Security Rules

- Unauthenticated requests are rejected.
- Only authorized approvers can approve or reject purchase orders.
- Users cannot approve their own purchase orders.
- Employees cannot access other employees' purchase orders.
- Submitted and approved purchase orders cannot be edited by creators.
- Rejection requires a reason.
- Only submitted purchase orders can be approved or rejected.
- Approval and rejection actions are recorded in the audit history.

### HTTP Status Codes

| Status | Meaning |
|---|---|
| 401 | Missing, invalid or expired authentication token |
| 403 | Authenticated user does not have the required permission |
| 404 | Requested resource does not exist or is inaccessible |
| 409 | Invalid state transition or conflicting operation |

**Authorization implementation:** Backend authentication dependencies and purchase-order authorization/business logic.

## 5. Purchase Order Approval Workflow

The application follows a controlled state-transition workflow.

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> SUBMITTED: Submit
    SUBMITTED --> APPROVED: Approve
    SUBMITTED --> REJECTED: Reject with reason
    REJECTED --> SUBMITTED: Edit and Resubmit
    APPROVED --> [*]
```

### Workflow Description

**Draft:** An employee creates a purchase order and can edit its details.

**Submitted:** The employee submits the purchase order for approval. The submitted record becomes locked for editing.

**Approved:** An authorized approver approves the purchase order. This is a final state.

**Rejected:** An approver rejects the purchase order with a mandatory reason. The creator can correct the same purchase order and submit it again.

Every important workflow action is recorded with the actor, action, timestamp and relevant comments.

## 6. Purchase Order History and Audit Trail

The application maintains a chronological record of purchase order activities using the existing `audit_logs` and `approvals` tables.

The PO Details page provides visibility into the purchase order lifecycle, including:

- Purchase order creation.
- Submission for approval.
- Rejection and rejection reason.
- Subsequent edits and resubmission.
- Final approval.

Each history entry identifies the actor, action, timestamp and associated comments where available.

Historical audit records are preserved rather than overwritten during subsequent workflow operations.

## 7. Database Design

The application uses Supabase PostgreSQL as its centralized database.

The main logical entities include:

| Table | Purpose |
|---|---|
| Users / Profiles | Application user information and roles |
| Purchase Orders | Purchase order header information and status |
| PO Line Items | Individual products, quantities and prices |
| Approvals | Approval and rejection records |
| Audit Logs | Chronological activity history |

The database maintains relationships between purchase orders, their creators, line items and workflow records.

Database schema changes are managed using Alembic migrations.

## 8. Error Handling and Health Check

The backend provides centralized API error handling to return appropriate error responses instead of exposing internal stack traces.

Application errors can be investigated using the deployment platform's logs.

The application exposes a health-check endpoint:

`GET /api/v1/health`

The Docker container also uses this endpoint for its health check.

## 9. Local Setup Instructions

### Prerequisites

- Python 3.12+
- Node.js 22+
- npm
- Git
- Supabase project

### Step 1: Clone the Repository

```bash
git clone https://github.com/anuraggupta9/22je0149_mCaffeine_FDE.git

cd 22je0149_mCaffeine_FDE
```

### Step 2: Configure Environment Variables

Configure the backend and frontend environment variables using the respective `.env.example` files.

Required configuration includes:

- Supabase project URL.
- Supabase publishable/anonymous key.
- Backend database connection configuration.
- Any additional backend secrets required by the application.

Never commit actual credentials or secret keys to GitHub.

### Step 3: Start the Backend

```bash
cd backend

python -m venv .venv
```

Activate the environment:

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

Start FastAPI:

```bash
uvicorn app.main:app --reload
```

### Step 4: Start the Frontend

Open another terminal:

```bash
cd frontend

npm install

npm run dev
```

Configure the frontend API URL to point to the locally running backend.

### Step 5: Docker Deployment

Build the Docker image:

```bash
docker build -t po-manager .
```

Run the application:

```bash
docker run -p 3000:80 \
  --env-file .env \
  po-manager
```

For production deployment, configure the required build arguments and runtime environment variables in Render.

## 10. Deployment

The application is deployed on Render using Docker.

**Live URL:** https://two2je0149-mcaffeine-fde.onrender.com/

The Dockerfile uses a multi-stage build:

1. Node.js builds the React frontend.
2. Python provides the FastAPI backend runtime.
3. Nginx serves the frontend and proxies API requests.
4. Supervisor manages the application processes.

This allows the frontend and backend to run within a single deployed container.

## 11. Test Credentials

The following four test accounts are required by the assignment. Populate this section with the actual configured credentials before submission.

| Test User | Role | Email | Password |
|---|---|---|---|
| creator1 | Creator | ADD_EMAIL | ADD_PASSWORD |
| creator2 | Creator | ADD_EMAIL | ADD_PASSWORD |
| approver1 | Approver | ADD_EMAIL | ADD_PASSWORD |
| lead1 | Creator + Approver | ADD_EMAIL | ADD_PASSWORD |

Do not use production administrator credentials as demo credentials.

## 12. PDF Processing

PDF processing is intended to reduce manual purchase order data entry.

The assignment specifies two implementation levels:

- **Level 1:** Extract PO number, date, vendor and total from digital PDFs, populate a review form and validate the extracted information.
- **Level 2:** Extract individual line items, including SKU, description, quantity, unit price and line total.

The system should validate required fields, positive quantities and prices, line-item calculations, PO totals and duplicate PO numbers on the backend.

Scanned or unreadable PDFs should be identified and sent for manual entry rather than populated with unreliable extracted values.

**Implementation status:** Update this section to specify the exact PDF extraction levels completed in the submitted build.

OCR for scanned documents is an optional future enhancement. It would involve converting PDF pages into images, extracting text through an OCR engine and passing the extracted data through the same validation pipeline.

## 13. Known Limitations and Future Improvements

Potential improvements include:

- OCR support for scanned purchase orders.
- Improved PDF parsing for different vendor templates.
- Automated email notifications for approval decisions.
- More comprehensive automated tests for authorization and workflow transitions.
- Improved monitoring and structured application logging.
- Advanced reporting and analytics for purchase order activities.

---

**Project developed by Anurag Kumar**  
IIT (ISM) Dhanbad | Admission Number: 22JE0149

**Assignment:** PEP Brands – Enterprise Engineering FDE Technical Assignment (mCaffeine & HYPHEN)
