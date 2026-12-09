frappe.query_reports["SmartBuy Opportunity Follow-up Status"] = {
    formatter(value, row, column, data, default_formatter) {
        const formatted = default_formatter(value, row, column, data);

        if (column.fieldname !== "followup_status" || !data) {
            return formatted;
        }

        const colors = {
            "Overdue": "red",
            "Due Today": "orange",
            "Upcoming": "green",
            "Date Missing": "gray",
        };

        const color = colors[value];
        if (!color) {
            return formatted;
        }

        return `<span class="indicator-pill ${color}">${formatted}</span>`;
    },
};