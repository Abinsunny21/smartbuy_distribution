import frappe  # type: ignore
from frappe import _  # type: ignore
from frappe.utils import getdate, today  # type: ignore


def execute(filters=None):
    current_date = getdate(today())

    columns = [
        {"fieldname": "name", "label": _("Opportunity"), "fieldtype": "Link",
         "options": "Opportunity", "width": 180},
        {"fieldname": "party_name", "label": _("Party"),
         "fieldtype": "Data", "width": 190},
        {"fieldname": "opportunity_owner", "label": _("Opportunity Owner"),
         "fieldtype": "Link", "options": "User", "width": 180},
        {"fieldname": "status", "label": _("Opportunity Status"),
         "fieldtype": "Data", "width": 135},
        {"fieldname": "custom_next_followup_date", "label": _("Next Follow-up Date"),
         "fieldtype": "Date", "width": 150},
        {"fieldname": "followup_status", "label": _("Follow-up Status"),
         "fieldtype": "Data", "width": 140},
        {"fieldname": "last_interaction_date", "label": _("Last Interaction Date"),
         "fieldtype": "Date", "width": 155},
        {"fieldname": "days_elapsed", "label": _("Days Since Activity"),
         "fieldtype": "Int", "width": 145},
        {"fieldname": "activity_status", "label": _("Activity Status"),
         "fieldtype": "Data", "width": 125},
    ]

    rows = frappe.get_list(
        "Opportunity",
        filters={"status": ["in", ["Open", "Replied", "Quotation"]]},
        fields=[
            "name",
            "party_name",
            "opportunity_owner",
            "status",
            "transaction_date",
            "custom_next_followup_date",
        ],
        order_by="custom_next_followup_date asc, name asc",
        limit_page_length=0,
    )

    if not rows:
        return columns, rows

    opportunity_names = [row.name for row in rows]
    interaction_dates = get_interaction_dates(opportunity_names)

    for row in rows:
        due_date = row.custom_next_followup_date
        if not due_date:
            row.followup_status = "Date Missing"
        elif getdate(due_date) < current_date:
            row.followup_status = "Overdue"
        elif getdate(due_date) == current_date:
            row.followup_status = "Due Today"
        else:
            row.followup_status = "Upcoming"

        activity = get_activity_status(
            row.transaction_date,
            interaction_dates[row.name],
            current_date,
        )
        row.update(activity)

    return columns, rows


def get_interaction_dates(opportunity_names):
    """Collect interaction dates for the Opportunities already visible in the report."""
    dates_by_opportunity = {name: [] for name in opportunity_names}

    notes = frappe.get_all(
        "CRM Note",
        filters={
            "parenttype": "Opportunity",
            "parentfield": "notes",
            "parent": ["in", opportunity_names],
        },
        fields=["parent", "added_on"],
    )
    for note in notes:
        dates_by_opportunity[note.parent].append(note.added_on)

    meetings = frappe.get_list(
        "Event",
        filters={
            "reference_doctype": "Opportunity",
            "reference_docname": ["in", opportunity_names],
            "event_category": "Meeting",
            "status": "Completed",
        },
        fields=["reference_docname", "starts_on", "ends_on"],
        limit_page_length=0,
    )
    for meeting in meetings:
        meeting_date = meeting.ends_on or meeting.starts_on
        dates_by_opportunity[meeting.reference_docname].append(meeting_date)

    communications = frappe.get_list(
        "Communication",
        filters={
            "reference_doctype": "Opportunity",
            "reference_name": ["in", opportunity_names],
            "communication_type": "Communication",
        },
        fields=["reference_name", "communication_date"],
        limit_page_length=0,
    )
    for communication in communications:
        dates_by_opportunity[communication.reference_name].append(
            communication.communication_date
        )

    return dates_by_opportunity


def get_activity_status(opportunity_date, interaction_dates, as_of_date):
    """Calculate inactivity in calendar days as of the report date."""
    report_date = getdate(as_of_date)

    past_interactions = []
    for value in interaction_dates:
        if value:
            interaction_date = getdate(value)
            if interaction_date <= report_date:
                past_interactions.append(interaction_date)

    last_interaction_date = max(past_interactions, default=None)
    start_date = last_interaction_date or getdate(opportunity_date)
    days_elapsed = (report_date - start_date).days
    activity_status = "Inactive" if days_elapsed >= 7 else "Active"

    return {
        "last_interaction_date": last_interaction_date,
        "days_elapsed": days_elapsed,
        "activity_status": activity_status,
    }