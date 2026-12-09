# pyright: reportMissingImports=false

import frappe
from frappe import _
from frappe.utils import getdate


def validate_followup_date(doc, method=None):
    followup_date = doc.get("custom_next_followup_date")
    opportunity_date = doc.get("transaction_date")

    if not followup_date or not opportunity_date:
        return

    if getdate(followup_date) < getdate(opportunity_date):
        frappe.throw(_("Next Follow-up Date must be on or after Opportunity Date."))