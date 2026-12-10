# SmartBuy Distribution

SmartBuy Distribution is a Frappe and ERPNext app for customer relationship management, sales, purchasing, and operational reporting for a distribution business. It adds a branded, session-authenticated portal and a small set of SmartBuy-specific validations, reports, and Desk configuration while relying on ERPNext for document models, accounting, stock, permissions, and workflow execution.

The current implementation targets Frappe and ERPNext 15. The live `smartbuy.localhost` site was inspected on 10 December 2026 and has Frappe 15.121.3, ERPNext 15.124.1, India Compliance 15.33.0, and SmartBuy Distribution 0.0.1 installed.

## Scope and architecture

- `/smartbuy` serves the public landing page and authenticated workspace.
- `/smartbuy-login?redirect-to=/smartbuy` uses Frappe sign-in and returns users to the portal.
- `smartbuy_distribution/www/` contains the portal and sign-in templates. `smartbuy_distribution/public/` contains the portal and login styles, JavaScript, and brand assets.
- The browser interface reads and writes through existing permission-checked Frappe and ERPNext APIs. Role-based navigation controls which workspaces are shown; ERPNext document permissions and workflows remain authoritative for records and actions.
- `smartbuy_distribution/hooks.py` registers the Opportunity follow-up date validation and narrowly filtered fixtures.
- `smartbuy_distribution/Opportunity.py` rejects a next follow-up date earlier than the Opportunity date.
- `smartbuy_distribution/smartbuy_distribution/report/` contains the Python, JavaScript, and JSON source for the two SmartBuy Script Reports.

The app does not replace Frappe Desk, ERPNext document types, accounting calculations, or stock calculations. Standard ERPNext forms, reports, and APIs remain available.

## Business flows

### CRM and sales

Capture and assign Leads, qualify them into Opportunities, record follow-up dates and CRM Notes, and prepare Quotations for workflow review. Accepted Quotations can continue into Sales Orders, Delivery Notes, Sales Invoices, and Payment Entries using ERPNext documents and mappings. Selling configuration includes customer groups, a Wholesale Selling price list, a quantity-based Institutional pricing rule, and a Net 30 payment terms template.

### Buying

Raise a Material Request, invite suppliers through a Request for Quotation, record Supplier Quotations, compare offers, and prepare a Purchase Order for approval. Purchase Receipts, Purchase Invoices, and Payment Entries continue the flow. The portal uses ERPNext's document mappers for supported source-to-target actions and opens mapped documents as drafts for review.

### Reporting

The portal includes role-aware workspaces, record lists and details, search, dashboard metrics, saved reports, and report/chart drill-downs. Values are read using the signed-in session and existing Frappe/ERPNext permissions.

## Roles and permissions

Portal workspace visibility is based on the signed-in user's roles:

| Workspace | Roles configured in the portal |
|---|---|
| CRM and Follow-up | Sales User, Sales Manager, Management |
| Selling | Sales User, Sales Manager, Management, Accounts User, Accounts Manager, Fulfillment User, Stock User, Delivery User |
| Buying | Purchase User, Purchase Manager, Management, Purchase Master Manager |
| Management | Sales Manager, Purchase Manager, Management, Accounts Manager, Accounts User |
| Administration | System Manager, Administrator |

These workspace rules are navigation only. The portal checks Frappe permissions before reading, creating, editing, submitting, or applying workflow actions, and the server validates requests again. The `Management` Role is included as a fixture. User accounts, passwords, role assignments, and other site-specific identities are not packaged. Create or enable destination users and assign their roles through the normal site administration process.

The fixtures include the current Custom DocPerm configuration scoped to Address, Quotation, Purchase Order, Sales Invoice, and Report. Review those overrides for the destination site's role model before importing them; fixture synchronization updates matching configuration records.

## Approval workflows

The live site has two active SmartBuy workflows. Both use the document's `base_grand_total` (company currency) for amount thresholds. On the current INR company, the thresholds correspond to rupees.

### Quotation Approval

The Quotation workflow uses Draft, Pending Executive Approval, Pending Sales Manager Approval, Pending Management Approval, Approved, and Returned for Correction states.

- Above ₹500,000: the Sales User routes the Quotation to Management; Management approves it.
- Up to and including ₹500,000, a Quotation at or above ₹50,000 or with a header or item-row manual discount routes to Sales Manager approval.
- Below ₹50,000 with no manual discount routes to the executive approval state, which is configured for the Sales User role.
- Sales Manager and Management can return a pending Quotation for correction. Sales User can revise a returned Quotation back to Draft.
- The workflow's configured approval transitions for the executive path allow self-approval. Confirm that this policy is appropriate before reusing the configuration in another organization.

The discount condition checks both the header discount and item-row discount percentage or amount.

### Purchase Order Approval

The Purchase Order workflow uses Draft, Pending Purchase Manager Approval, Pending Management Approval, Approved, and Returned for Correction states.

- Up to and including ₹200,000: the Purchase User sends the Purchase Order to Purchase Manager approval.
- Above ₹200,000: the Purchase User sends it to Management approval.
- The authorized Purchase Manager or Management role can approve or return a pending order. Purchase User can revise a returned order to Draft.
- Approval sets the workflow state to Approved and `docstatus` to submitted. The approval transitions disallow self-approval.

## Reports and dashboard configuration

Two SmartBuy Script Reports are shipped as app source and are not duplicated in fixtures:

- **SmartBuy Opportunity Follow-up Status** — available to Sales User, Sales Manager, and Management. It reports active Opportunities, classifies follow-up dates as missing, overdue, due today, or upcoming, and reports elapsed calendar days since the latest qualifying activity. Seven or more days is classified as Inactive. Qualifying activity includes CRM Notes, completed Opportunity meetings, and Communications on or before the report date.
- **SmartBuy Monthly Sales Commission** — available to Accounts User and Accounts Manager. It requires a Company and any date in the commission month, uses submitted Sales Invoices and Sales Team allocations, offsets returns, and uses INR company-currency thresholds. Non-positive eligible sales earn 0%; positive sales below ₹500,000 earn 1%; ₹500,000 through ₹1,000,000 inclusive earn 2%; amounts above ₹1,000,000 earn 3%.

The site also has the saved Report Builder report **SmartBuy Pending Opportunity Follow-ups.** ERPNext supplies its standard Sales Analytics, Purchase Analytics, Supplier Quotation Comparison, and standard charts; those standard report definitions are not copied into SmartBuy fixtures.

The **SmartBuy Overview** dashboard contains seven Number Cards: total Leads, total Quotations, Quotations pending approval, total Sales Orders, total Suppliers, Supplier Quotations pending review, and Purchase Orders pending approval. Its charts are the standard Lead Source chart and the **SmartBuy Opportunities by Status** chart, each displayed at half width. The SmartBuy chart is grouped by Opportunity status and filtered to the configured company.

## Fixture package

The live export completed on 10 December 2026 with 22 JSON fixture files and 98 configuration records. The checked-in package includes:

| Configuration | Records |
|---|---:|
| Role | 1 |
| Custom Role | 1 |
| Custom DocPerm | 32 |
| Custom Fields | 5 |
| Property Setters | 3 |
| Workflows | 2 |
| Workflow States | 7 |
| Workflow Action Masters | 7 |
| Assignment Rules | 2 |
| Number Cards | 7 |
| Dashboard Charts | 1 |
| Dashboard | 1 |
| Saved Report Builder report | 1 |
| Selected reusable masters and commercial configuration | 28 |
| **Total** | **98** |

The selected reusable configuration consists of four Customer Groups, four Supplier Groups, three Item Groups, seven Lead Sources, six Opportunity Lost Reasons, one Price List, one Payment Term, one Payment Terms Template, and one Pricing Rule. The two SmartBuy Script Reports are installed from app source instead of fixtures.

Fixture filters in `hooks.py` select named SmartBuy records and the listed configuration DocTypes. They do not export Users, site settings, credentials, backups, Customer or Supplier records, or business transactions. India Compliance-generated GST fields and property changes are not duplicated; install the compatible India Compliance app when those regional fields are needed.

Assignment Rule assignee lists and cursors are site-specific. The exported fixtures intentionally clear the round-robin `users` list, `last_user`, and `current_index`; configure active Sales User assignees on the destination site. The Dashboard Chart's `last_synced_on` value is also cleared because it is runtime state. No live-site configuration was changed by this cleanup.

Some configuration references destination records that are not fixtures. In particular, the company **SmartBuy Distributors**, the item referenced by the Institutional Pricing Rule, a suitable Sales User for assignment, and any Supplier, Customer, Address, warehouse, or Item Price data must be provisioned or mapped locally. The Wholesale Selling Price List and pricing rule do not include individual Item Price records. The current company's INR currency is required by the commission report.

## Installation and setup

Use a fresh Frappe/ERPNext 15 bench. The current site also has India Compliance installed for regional GST fields; India Compliance is not declared as a mandatory app dependency in `hooks.py`.

```bash
cd ~/frappe-bench
bench get-app --branch develop https://github.com/Abinsunny21/smartbuy_distribution.git
bench new-site smartbuy-demo.localhost
bench --site smartbuy-demo.localhost install-app erpnext
# Optional for the site's India GST configuration:
bench --site smartbuy-demo.localhost install-app india_compliance
bench --site smartbuy-demo.localhost install-app smartbuy_distribution
bench --site smartbuy-demo.localhost migrate
bench build --app smartbuy_distribution
```

Complete the site setup and create the destination company with its default currency. Review the fixture references and Custom DocPerm records before using the portal. Configure the Lead Assignment Rule assignees, create and assign user roles, and provision the required commercial masters and operational data. If India Compliance is used, install it before SmartBuy and use its supported setup flow for GST fields and tax configuration.

The fixtures are synchronized as part of Frappe's normal app migration. To refresh them from a configured source site:

```bash
cd ~/frappe-bench
bench --site smartbuy.localhost export-fixtures --app smartbuy_distribution
```

Before committing that export, inspect every fixture diff. Remove deployment-specific assignment-rule user references and round-robin cursors (`users`, `last_user`, and `current_index`) and clear `Dashboard Chart.last_synced_on`. Do not commit Users, credentials, site configuration, backups, or operational records. Then review the output with:

```bash
git -C apps/smartbuy_distribution diff -- smartbuy_distribution/fixtures
```

## Verification and known gaps

Completed for the current package:

- Read-only inspection of the live site's installed apps, roles, SmartBuy custom fields, property setters, workflows, assignment rules, permission overrides, reports, dashboard, cards, and chart.
- Live fixture export with the command above; the resulting 22 files contain 98 records after removing user-specific assignment state and a runtime chart timestamp.
- Fixture JSON validation, JavaScript syntax checks, Python source compilation checks, and Git whitespace validation for this packaging update.

Still to verify on a disposable or clean destination site:

- Install and migrate this fixture package from scratch, then check link dependencies and destination-specific permission effects.
- Run authenticated browser checks for Sales User, Sales Manager, Purchase User, Purchase Manager, Management, and accounts roles. This documentation update did not verify those UI sessions.
- Reconcile workflow threshold boundaries, report totals, dashboard cards, and role-specific access against authorized site records.
- Configure and verify assignment-rule users, company and item dependencies, GST setup, and any local supplier/customer data.

No migration, live business-record change, staging, commit, or push was performed as part of preparing this package.

## License

MIT.
