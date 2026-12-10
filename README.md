# SmartBuy Distribution

SmartBuy Distributors sells electronics, home appliances and office equipment to retail, wholesale, corporate and institutional customers. This assessment app brings enquiries, quotations, procurement, follow-ups and performance reporting into one ERPNext v15 site. Sales and purchase staff work through role-specific approvals. Management can trace an amount or count on the dashboard back to the business records.

**Delivery status.** This is the pre-testing implementation checkpoint. The examples below are historical observations on the training site. The live configuration re-export is complete; final multi-user testing and clean-site reproduction remain open. The portal uses existing Frappe sessions, document permissions, workflows and ERPNext APIs.

## Requirements mapped to the implementation

| Business requirement | Implementation | Remaining acceptance work |
|---|---|---|
| Capture enquiries, assign leads and track conversion | Lead Source, four Customer Groups, filtered Lead Customer Category, two Assignment Rules, standard Opportunity and Customer links | Demonstrate lead conversion and assignee reporting. Agree on the conversion numerator and denominator. |
| Price by customer category and track the customer relationship | Standard Selling, Wholesale Selling, customer-specific Item Price, institutional quantity rule, GST fields, account manager, payment terms and customer history | Reconcile all four portal pricing paths with Desk. One earlier portal lookup yielded a zero final rate. |
| Approve discounts and orders | Quotation validity, six workflow states, role-dependent actions, Sales Order customer reference and expected delivery date | Verify expiry enforcement and own-discount restrictions. Record customer acceptance/rejection separately from internal approval. |
| Compare supplier offers and approve purchases | Supplier groups and contacts, Material Request, RFQ, Supplier Quotations, comparison, review flag, approved PO and Purchase Analytics | Verify a reusable comparison of price, delivery and terms. Define and demonstrate supplier performance. |
| Track activity and lost opportunities | Next Follow-up Date, CRM Note, completed meetings, communications, lost reasons and follow-up report | Investigate the reported lost reason clearing during save. Verify closure and report access under each role. |
| Calculate monthly commission | Submitted invoice net sales in company currency, Sales Team allocation, return adjustment and monthly slabs | Test split allocations, returns, rounding and slab boundaries. |
| Provide management reporting | Seven Number Cards, two charts, two Script Reports, saved follow-up report, Sales Analytics and Purchase Analytics | Reconcile counts, filters and drill-downs with source documents in each authorized role. |

## Business scenarios and approvals

**Sales.** Record a Lead and qualify it into an Opportunity. A representative records discussions and the next contact date, prepares a priced Quotation and routes it to the correct approver. After customer acceptance, create the linked Sales Order. Delivery Note, Sales Invoice and Payment Entry extend the flow through stock fulfilment, billing and collection where applicable. Follow the site's stock settings to prevent duplicate stock postings.

**Buying.** Raise a Material Request, send one RFQ to multiple suppliers, compare their offers and prepare a Purchase Order for approval. Receive eligible quantities on a Purchase Receipt, book the Purchase Invoice and settle it with a Payment Entry. The portal uses existing document mappers for supported actions. Review the supplier, quantities, warehouses, rates and source references before saving the next document.

| Document and condition | Approval route |
|---|---|
| Quotation below ₹50,000 with zero manual discount | Sales Executive through the Sales User role |
| Quotation up to ₹5,00,000 with a manual header or line discount, or ₹50,000–₹5,00,000 inclusive | Sales Manager |
| Quotation above ₹5,00,000 | Management |
| Purchase Order up to and including ₹2,00,000 | Purchase Manager. Equality was a business decision because the case study specified only below and above. |
| Purchase Order above ₹2,00,000 | Management |

Workflow routing uses the company-currency grand total. An approved document has docstatus 1. A returned document can follow the configured revision action back to Draft. The institutional rule tested on the router sets a price with zero manual discount.

## Implementation checkpoint ledger

The notebook groups multiple setup actions into a single checkpoint in several places. This ledger follows the completed work by business outcome. Transaction IDs identify training-site examples.

| Checkpoint | Work completed or observed |
|---|---|
| Bench and site | Checked versions and name availability, created smartbuy.localhost and smartbuy_distribution, corrected the stale app-list entry that blocked the build, then installed ERPNext and the custom app. Verified site-specific installed apps. |
| Organization | Resolved the site-specific login, completed the setup wizard and verified SmartBuy Distributors, abbreviation SD. The portal development server used port 8001. |
| Item masters | Created three product groups plus sample router, microwave and printer. The actual router recorded in the quotation and pricing rule is SD-ROUTER-001. |
| Sales users | Created Afeef under the Sales Team group, set up Afeef as Sales User and Sanjay as Sales Manager. Created the Management role with Desk access and assigned it to Rahul. |
| Buying users | Created separate enabled System Users for Purchase User and Purchase Manager so preparation and approval can be tested independently. |
| Customer and supplier masters | Set up four customer groups and four supplier groups. Added Metro Wholesale Traders, Vertex Office Solutions, Horizon Technical Institute, Malabar Electronics Supply and Cochin Network Traders as sample parties. Linked supplier contacts. |
| GST | Inspected Customer, Supplier and Address fields before and after installing India Compliance. Confirmed GSTIN and GST category fields in the site metadata. |
| Commercial terms | Set router Standard Selling to ₹5,000, Metro wholesale to ₹4,500 and Vertex negotiated price to ₹4,700. Assigned SmartBuy Net 30 (100% due after 30 days) and account manager Sanjay to Vertex. The account manager coordinates the relationship. Sales Team allocation determines commission. |
| Quantity pricing | Institutional pricing rule PRLE-0001 set the router price to ₹4,400 at 10 Nos. Nine routers yielded ₹45,000 and ten yielded ₹44,000. |
| Quotation checks | SAL-QTN-2026-00001 had the fixed rate and zero manual discount. SAL-QTN-2026-00002 had ₹500 header discount. SAL-QTN-2026-00003 had 5% line discount at ₹4,750. The workflow condition distinguished these three cases. |
| Sales workflow | Configured states, role permissions, transitions and revision. SAL-QTN-2026-00004 went through executive approval. SAL-QTN-2026-00005 reached Pending Sales Manager Approval. Further transition and authorization tests were deferred. |
| Purchase workflow | Configured Draft, Pending Purchase Manager Approval, Pending Management Approval, Returned for Correction and Approved. Checked Management permissions and activated the workflow. |
| Lead channels and assignment | Configured Website, Social Media, Email, Telephone, Existing Customer, Marketing Campaigns and Direct Sales. Added and exported the category link filtered to the four groups. General enquiries use round robin. Direct Sales uses Lead Owner. The snapshot has one round-robin representative. |
| Opportunity setup | Inspected date fields, configured Next Follow-up Date for Open, Replied and Quotation and added the server-side lower bound. An earlier date was blocked and the same date allowed. Created lost-reason choices and recorded the unresolved save issue. |
| Supplier comparison | MAT-MR-2026-00001 requested 10 routers for Stores - SD. PUR-RFQ-2026-00001 included both suppliers. Malabar quoted ₹3,650 each (₹36,500) on PUR-SQTN-2026-00002. Cochin quoted ₹3,800 each (₹38,000) on PUR-SQTN-2026-00003. Both quotations were submitted and reviewed. PUR-ORD-2026-00001 was created from the selected offer. |
| Sales and commission | Afeef's contribution carried from SAL-ORD-2026-00001 to SINV-26-00001. ₹5,000 eligible sales yielded ₹50 commission. Sales Manager and Management viewed the result in Desk. |
| Follow-up reports | Configured a saved Report Builder view, date sorting and a Script Report with overdue highlighting. Verified a persistent CRM Note and recorded a completed meeting. Vertex's 11 December follow-up displayed Upcoming on 9 December. Its 9 December interaction displayed zero elapsed days and Active. |
| Inactivity rule | Six elapsed calendar days yielded Active; seven yielded Inactive. With no interaction, the report counts from the Opportunity Date and leaves Last Interaction Date blank. |
| Management dashboard | Added total leads, quotations, sales orders and suppliers, quotations pending approval, supplier quotations pending review and POs pending approval. Added Lead Source and Opportunities by Status charts at half width. Two reviewed offers yielded zero pending reviews; the last recorded pending PO count was one. Sales Analytics showed ₹5,000 under Retail Customer. |
| Frontend | Built landing and sign-in, role workspaces, dashboard, lists, document details, search, profile, reports and drill-downs. Corrected role lookup timing. Added customer and quotation forms, linked draft creation, standard Submit, workflow actions, supplier review and Opportunity notes. Removed an unavailable workflow field from Sales Order list queries. |
| Navigation and configuration delivery | Clear global search after selection and guard against stale asynchronous results. Store internal views in tab history for Back and Forward. Expanded the fixture inventory below. Live role and browser checks are pending. |

**Portal maintenance update.** The implementation now renders the permission-checked Opportunity `notes` child table as escaped text, ordered newest first, with its saved author and timestamp when returned. This is the ERPNext CRM Notes field; it does not read timeline comments. The existing `add_note` write path is unchanged. Dynamic Link suggestions now follow their controlling Select field and ignore stale lookup responses; row actions that open records say **View**. The profile menu includes **Switch to Desk**. These changes are source- and metadata-reviewed, but signed-in browser behavior and the example Opportunity still need live verification.

## Report calculations

**SmartBuy Opportunity Follow-up Status** reads active Opportunities visible to the user. Scheduled dates yield Date Missing, Overdue, Due Today or Upcoming. Activity uses the latest eligible note, completed meeting or communication on or before the report date. Seven elapsed calendar days gives Inactive. Each run recalculates the values. Users with different access to activities may see different last interaction dates.

**SmartBuy Monthly Sales Commission** groups eligible submitted sales by company, month and salesperson. It uses invoice net sales and Sales Team contributions, including returns. The applicable rate applies to the full eligible monthly amount. Nonpositive eligible sales earn zero, positive sales below ₹5 lakh earn 1%, ₹5–10 lakh inclusive earn 2%, and above ₹10 lakh earns 3%.

## Application structure

| Path | Purpose |
|---|---|
| smartbuy_distribution/www/ | Branded portal and sign-in templates |
| smartbuy_distribution/public/ | Scoped styles, JavaScript and brand assets |
| smartbuy_distribution/Opportunity.py | Server-side follow-up date check |
| smartbuy_distribution/hooks.py | Document event and filtered fixture definitions |
| smartbuy_distribution/smartbuy_distribution/report/ | Commission and follow-up Script Reports |
| smartbuy_distribution/fixtures/ | Transferable Desk configuration and selected reusable masters |

Open **/smartbuy** for the landing page or authenticated workspace. **/smartbuy-login?redirect-to=%2Fsmartbuy** opens the branded sign-in. Use the site-specific hostname throughout the session. The portal uses the signed-in user's permissions. Administrator access, role navigation and successful access to an individual record are distinct checks.

## Installation and fixture transfer

Training versions were Bench 5.31.0, Frappe 15.121.3, ERPNext 15.124.1 and India Compliance 15.33.0 on Ubuntu with MariaDB. Use a separate demonstration site for reproduction. The following example assumes the compatible ERPNext and India Compliance apps are available in the bench. Fetch the SmartBuy app only if it is absent.

```bash
cd ~/frappe-bench
bench get-app --branch develop https://github.com/Abinsunny21/smartbuy_distribution.git
bench new-site smartbuy-demo.localhost
bench --site smartbuy-demo.localhost install-app erpnext
bench --site smartbuy-demo.localhost install-app india_compliance
```

Complete organization setup (SmartBuy Distributors, SD, INR). Prepare the assignment-rule user and the linked item SD-ROUTER-001 for the destination, including relevant master dependencies. Configure authorized users and appropriate roles. Then install and inspect the output for unresolved fixture dependencies.

```bash
bench --site smartbuy-demo.localhost install-app smartbuy_distribution
bench build --app smartbuy_distribution
bench --site smartbuy-demo.localhost list-apps
```

**Fixture coverage.** The 22 JSON files cover Management role, document and report permission overrides, customer/supplier/item groups, Lead Sources, lost reasons, Wholesale Selling, Net 30 term and template, institutional Pricing Rule, custom fields and field order, workflow states/actions and both workflows, both assignment rules, seven Number Cards, custom chart, dashboard and saved follow-up report. ERPNext supplies its standard charts and reports. The two custom Script Reports ship as source.

**Live export.** On 10 December 2026, `bench --site smartbuy.localhost export-fixtures --app smartbuy_distribution` completed successfully: 22 JSON files with 98 configuration records. The export included the filtered SmartBuy workflows, assignment rules, custom fields, permission overrides, dashboard, cards, chart, saved report and selected setup configuration. The two custom Script Reports remain app source files.

**Provenance and limits.** The prepared fixture set was first reconstructed from selected configuration tables in the source site's backup dated 10 December 2026 at 00:00:06, then replaced by the successful live export above. A clean-site installation still needs verification. The rules contain links to the site-specific company, item and assignment user. Provision equivalents or adapt those links for a different installation. Users, passwords, private site settings, customer/supplier identities, transactional documents and individual Item Price records must be managed separately. No database backup belongs in the repository.

After approved Desk configuration changes, regenerate fixtures on the source bench and review the diff. Add new configuration names to the filters where appropriate.

```bash
cd ~/frappe-bench
bench --site smartbuy.localhost export-fixtures --app smartbuy_distribution
git -C apps/smartbuy_distribution diff -- smartbuy_distribution/fixtures
```

On existing destinations review the permission overrides for Address, Report, Quotation, Purchase Order and Sales Invoice before migrating. Frappe can replace matching records during fixture synchronization.

## Final verification sequence

1. Start at the landing page. Verify branded login and logout with Rahul (Management) first, then Afeef, Sanjay, the two purchase roles and Administrator. Check permitted and denied searches, lists, profile, cards and reports as the actual user.
2. Select a global search result by mouse and keyboard, then start another search. Check dashboard → list → record → Back twice → Forward twice. Include chart drill-downs, reports, refresh, mapped drafts and sign-out.
3. Exercise lead assignment and conversion, follow-up dates, persisted notes and lost reasons, the inactivity boundary and role-specific report access.
4. Reconcile portal pricing with Desk; test quotation validity, own discounts, approval limits, corrections, customer acceptance, stock fulfilment, invoice and settlement.
5. Follow Material Request through payment, checking mapped source references, pending quantities, supplier review, exact PO boundary and role-dependent transitions.
6. Compare commissions, credits, cards and analytics against source documents. Record actual results and reproduce the configuration on a clean compatible site.

Use a disposable site or simulated responses for write scenarios until live test transactions are authorized. Historical Desk demonstrations and simulated portal responses provide different kinds of evidence and should be recorded separately.

## License

MIT.
