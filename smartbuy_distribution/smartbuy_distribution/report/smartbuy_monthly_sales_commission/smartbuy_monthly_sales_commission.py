# Copyright (c) 2026, Abin and contributors
# For license information, please see license.txt

from decimal import Decimal, ROUND_HALF_UP

import frappe  # type: ignore[import-not-found]
from frappe import _  # type: ignore[import-not-found]
from frappe.utils import get_first_day, get_last_day, getdate  # type: ignore[import-not-found]


PAISE = Decimal("0.01")
HUNDRED = Decimal("100")


def execute(filters=None):
    filters = frappe._dict(filters or {})

    if not filters.company or not filters.month_date:
        frappe.throw(_("Select a Company and a date in the commission month."))

    currency = frappe.db.get_value("Company", filters.company, "default_currency")
    if currency != "INR":
        frappe.throw(_("This report uses SmartBuy's INR commission thresholds."))

    selected_date = getdate(filters.month_date)
    invoices = frappe.get_list(
        "Sales Invoice",
        filters={
            "company": filters.company,
            "docstatus": 1,
            "posting_date": [
                "between",
                [get_first_day(selected_date), get_last_day(selected_date)],
            ],
        },
        fields=["name", "base_net_total", "is_return"],
        order_by="posting_date asc, name asc",
        limit_page_length=0,
    )

    totals = {}
    for invoice in invoices:
        allocate_invoice(invoice, totals)

    rows = []
    for person, amounts in sorted(totals.items(), key=lambda entry: (entry[0] is None, entry[0] or "")):
        eligible = amounts["sales"] - amounts["returns"]
        rate = commission_rate(eligible) if person else 0
        commission = (eligible * rate / HUNDRED).quantize(PAISE, rounding=ROUND_HALF_UP)

        rows.append({
            "month": selected_date.strftime("%Y-%m"),
            "sales_person": person or _("Unallocated"),
            "sales": amounts["sales"],
            "returns": amounts["returns"],
            "eligible": eligible,
            "rate": rate,
            "commission": commission,
            "invoices": ", ".join(amounts["invoices"]),
        })

    return get_columns(), rows


def allocate_invoice(invoice, totals):
    amount = Decimal(str(invoice.base_net_total or 0)).quantize(PAISE, rounding=ROUND_HALF_UP)
    team = frappe.get_all(
        "Sales Team",
        filters={
            "parenttype": "Sales Invoice",
            "parentfield": "sales_team",
            "parent": invoice.name,
        },
        fields=["sales_person", "allocated_percentage"],
        order_by="idx asc",
    )

    # Round cumulative shares so splitting an invoice never creates or loses a paisa.
    total_percent = Decimal("0")
    allocated = Decimal("0")
    for member in team:
        percent = Decimal(str(member.allocated_percentage or 0))
        if percent < 0 or total_percent + percent > HUNDRED:
            frappe.throw(_("Invalid Sales Team contribution on invoice {0}.").format(invoice.name))
        if not percent:
            continue

        total_percent += percent
        cumulative = (amount * total_percent / HUNDRED).quantize(PAISE, rounding=ROUND_HALF_UP)
        share = cumulative - allocated
        record_share(totals, member.sales_person or None, invoice, share)
        allocated = cumulative

    remainder = amount - allocated
    if remainder:
        record_share(totals, None, invoice, remainder)


def record_share(totals, person, invoice, share):
    amounts = totals.setdefault(person, {
        "sales": Decimal("0"),
        "returns": Decimal("0"),
        "invoices": [],
    })

    if invoice.is_return:
        # A credit note has a signed net amount. Display its deduction as a positive value.
        amounts["returns"] -= share
    else:
        amounts["sales"] += share

    if invoice.name not in amounts["invoices"]:
        amounts["invoices"].append(invoice.name)


def commission_rate(eligible):
    if eligible <= 0:
        return 0
    if eligible < 500000:
        return 1
    if eligible <= 1000000:
        return 2
    return 3


def get_columns():
    return [
        {"fieldname": "month", "label": _("Month"), "fieldtype": "Data", "width": 90},
        {"fieldname": "sales_person", "label": _("Sales Person"), "fieldtype": "Data", "width": 160},
        {"fieldname": "sales", "label": _("Allocated Sales (₹)"), "fieldtype": "Currency", "options": "INR", "width": 150},
        {"fieldname": "returns", "label": _("Returns (₹)"), "fieldtype": "Currency", "options": "INR", "width": 120},
        {"fieldname": "eligible", "label": _("Eligible Net Sales (₹)"), "fieldtype": "Currency", "options": "INR", "width": 160},
        {"fieldname": "rate", "label": _("Commission Rate"), "fieldtype": "Percent", "width": 125},
        {"fieldname": "commission", "label": _("Commission (₹)"), "fieldtype": "Currency", "options": "INR", "width": 145},
        {"fieldname": "invoices", "label": _("Invoice References"), "fieldtype": "Data", "width": 220},
    ]