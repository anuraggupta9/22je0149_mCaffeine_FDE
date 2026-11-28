# PO Manager – PEP Brands FDE Technical Assignment

**Candidate:** Anurag Kumar  
**Admission Number:** 22JE0149  
**Institute:** IIT (ISM) Dhanbad

<details>
<summary><strong>Project Links</strong></summary>

- **Live Application:** https://two2je0149-mcaffeine-fde.onrender.com/
- **GitHub Repository:** https://github.com/anuraggupta9/22je0149_mCaffeine_FDE
- **Claude AI Development Session 1:** https://claude.ai/chat/7dcce639-a9a8-458e-b499-b72e3ab40662
- **Claude AI Development Session 2:** https://claude.ai/chat/8c439dd3-1b59-47d4-b7aa-0ccc0d8d6a54

</details>

---

## 1. Project Overview

PO Manager is a web-based Purchase Order (PO) management and approval system developed as part of the PEP Brands Forward Deployed Engineer (FDE) technical assignment.

The application aims to replace the traditional inbox-and-spreadsheet-based purchase order process with a centralized platform where employees can create, manage and submit purchase orders, while authorized approvers can review, approve or reject them.

The primary objective is to reduce manual errors, prevent unauthorized approvals, maintain a complete audit trail and provide visibility into the entire purchase order lifecycle.

### Key Features

- User authentication using Supabase Auth.
- Role-based access control.
- Purchase order creation, editing and submission.
- Approval and rejection workflow.
- Prevention of self-approval.
- Purchase order history and audit logging.
- Role-based Approval Workflow dashboard.
- Centralized database using Supabase PostgreSQL.
- REST API powered by FastAPI.
- Docker-based deployment on Render.

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React.js, Vite |
| Backend | Python, FastAPI |
| Authentication | Supabase Auth |
| Database | Supabase PostgreSQL |
| ORM | SQLAlchemy 2.0 |
| Data Validation | Pydantic |
| Database Migrations | Alembic |
| API Communication | REST API |
| Containerization | Docker |
| Deployment | Render |
| Version Control | Git, GitHub |

## 3. System Architecture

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
2. Supabase Auth handles user authentication.
3. After successful login, the frontend obtains an access token.
4. The frontend sends authenticated API requests to FastAPI.
5. FastAPI verifies the JWT and identifies the authenticated user.
6. The backend checks the user's application role, ownership and requested operation.
7. SQLAlchemy communicates with Supabase PostgreSQL to perform authorized operations.
8. The backend returns the appropriate response to the frontend.
9. Workflow activities are recorded in the audit history.

Authorization and business rules are enforced on the backend rather than relying only on frontend visibility.

## 4. Authentication and Role-Based Access Control

Supabase Auth is responsible for user authentication and password management, while custom authorization logic is implemented inside FastAPI.

### Authentication

- Email and password authentication.
- Supabase access-token integration.
- JWT verification on protected API endpoints.
- Current-user dependency for identifying authenticated users.
- Application user profiles linked to Supabase user IDs.
- Application-level roles maintained in PostgreSQL.

### Application Roles

| Role | Permissions |
|---|---|
| Creator / Employee | Create, view, edit and submit own purchase orders |
| Approver | View submitted purchase orders and approve or reject eligible requests |
| Creator + Approver | Perform both roles but cannot approve or reject their own purchase orders |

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

| Status Code | Meaning |
|---|---|
| 401 | Missing, invalid or expired authentication token |
| 403 | Authenticated user does not have the required permission |
| 404 | Requested resource does not exist or is inaccessible |
| 409 | Invalid state transition or conflicting operation |

**Authorization implementation:** FastAPI authentication dependencies and backend purchase-order authorization/business logic.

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

**1. Draft**

An employee creates a purchase order and can edit its details.

**2. Submitted**

The employee submits the purchase order for approval. The submitted record becomes locked for editing.

**3. Approved**

An authorized approver approves the purchase order. This is a final state.

**4. Rejected**

An approver rejects the purchase order with a mandatory reason. The creator can correct the same purchase order and submit it again.

Every important workflow action is recorded with the actor, action, timestamp and relevant comments.

## 6. Purchase Order History and Audit Trail

The application maintains a chronological record of purchase order activities using the `audit_logs` and `approvals` tables.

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

The main database entities include:

| Table | Purpose |
|---|---|
| `users` | Application user information and roles |
| `purchase_orders` | Purchase order header information and status |
| `line_items` | Individual products, quantities and prices |
| `approvals` | Approval and rejection records |
| `audit_logs` | Chronological activity history |

The database maintains relationships between purchase orders, their creators, line items and workflow records.

SQLAlchemy 2.0 is used for database interaction, while Alembic manages database schema migrations.

UUIDs are used for primary identifiers.

## 8. PDF Processing and Validation

PDF processing is intended to reduce manual purchase order data entry.

The assignment defines two implementation levels:

### Level 1 – Header Extraction

- Extract PO number.
- Extract PO date.
- Extract vendor name.
- Extract PO total.
- Populate a review form.
- Allow users to correct extracted information.
- Identify unreadable PDFs.

### Level 2 – Line Item Extraction

- Extract SKU.
- Extract product description.
- Extract quantity.
- Extract unit price.
- Extract line total.
- Display extracted line items in an editable table.

### Validation Rules

The backend should validate:

1. Required fields are present.
2. Quantity and unit price are positive.
3. Quantity multiplied by unit price matches the line total.
4. Sum of line totals matches the PO total, within ₹1.
5. Duplicate PO numbers are rejected using a database-level unique constraint.

Scanned or unreadable PDFs should be identified and sent for manual entry instead of populating the form with unreliable extracted values.

**PDF implementation status:** Specify the exact completed extraction level (L1, L2 or neither) in the final submission. Do not claim OCR support unless implemented.

### Future OCR Enhancement

OCR (Optical Character Recognition) can be introduced to support scanned purchase orders.

The proposed process would involve:

1. Converting PDF pages into images.
2. Extracting text using an OCR engine.
3. Parsing the extracted content into structured PO fields.
4. Running the same backend validation rules.
5. Allowing users to review and correct extracted values.

## 9. Error Handling and Health Check

The backend provides centralized error handling to return appropriate API error responses instead of exposing internal stack traces.

Application errors are logged for debugging and can be investigated through the Render deployment logs.

The application provides a health-check endpoint:

`GET /health`

The endpoint should return a healthy response only when the application is running and the database connection is available.

## 10. Deployment Architecture

The application is deployed on Render using Docker.

**Live URL:** https://two2je0149-mcaffeine-fde.onrender.com/

The Docker deployment packages the application and its runtime dependencies into a container.

The deployment process includes:

1. Building the React frontend.
2. Preparing the FastAPI backend runtime.
3. Configuring application processes and networking.
4. Connecting to Supabase PostgreSQL.
5. Starting the application through the Docker deployment configuration.

Environment variables are used to configure application secrets and external service connections.

No database data is intended to depend on the container's local filesystem.

## 11. Demo Credentials

The following account is provided for evaluating the approver workflow.

<details>
<summary><strong>Approver Account – Demo Login</strong></summary>

| Field | Value |
|---|---|
| Role | Approver |
| Email | 22je0149@iitism.ac.in |
| Password | 123456 |

</details>

**Important:** This is a dedicated demo account for assignment evaluation. These credentials are publicly visible in this repository, so use only a disposable test account and rotate its password after evaluation.

## 12. Local Setup Instructions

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

Configure the backend and frontend environment variables using their respective `.env.example` files.

Required configuration includes:

- Supabase project URL.
- Supabase publishable/anonymous key.
- Backend database connection URL.
- Any additional backend secrets required by the application.

Never commit actual credentials or secret keys to GitHub.

### Step 3: Start the Backend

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

Run the container:

```bash
docker run -p 3000:80 \
  --env-file .env \
  po-manager
```

Configure all required environment variables before starting the container.

## 13. AI Development Transcript

AI tools were used during the development process for problem breakdown, architecture planning, implementation assistance, debugging and refinement.

The development conversations are provided below for transparency and to demonstrate the development process.

### Claude AI Development Sessions

**Session 1 – Project Development**

[Open Claude Conversation 1](https://claude.ai/chat/7dcce639-a9a8-458e-b499-b72e3ab40662)

**Session 2 – Project Development and Implementation**

[Open Claude Conversation 2](https://claude.ai/chat/8c439dd3-1b59-47d4-b7aa-0ccc0d8d6a54)

### AI Usage

AI assistance was used for:

- Understanding assignment requirements and breaking them into implementation phases.
- Planning backend architecture and database models.
- Implementing authentication and role-based access control.
- Developing purchase order management and approval workflows.
- Debugging API integration and deployment issues.
- Improving frontend and backend integration.

AI-generated suggestions were reviewed, tested and modified during implementation to ensure they aligned with the application's requirements.

**Conversation exports:** Unedited AI conversation exports should be maintained in the repository under:

```text
ai-session/
├── session-1/
└── session-2/
```

Both sessions are included to provide transparency into the development process.

## 14. Known Limitations and Future Improvements

Potential improvements include:

- OCR support for scanned purchase orders.
- Improved PDF parsing for different vendor templates.
- Automated email notifications for approval decisions.
- More comprehensive automated tests for authorization and workflow transitions.
- Improved monitoring and structured application logging.
- Advanced reporting and analytics for purchase order activities.
- Better handling of different vendor document formats.

---

**Developed by Anurag Kumar**  
IIT (ISM) Dhanbad | Admission Number: 22JE0149

**Assignment:** PEP Brands – Enterprise Engineering FDE Technical Assignment  
**Brands:** mCaffeine and HYPHEN
