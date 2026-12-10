app_name = "smartbuy_distribution"
app_title = "Smartbuy Distribution"
app_publisher = "Abin"
app_description = "CRM, selling and procurement for SmartBuy Distributors"
app_email = "abinsunny216@gmail.com"
app_license = "mit"

# Apps
# ------------------

# required_apps = []

# Each item in the list will be shown as an app in the apps page
# add_to_apps_screen = [
# 	{
# 		"name": "smartbuy_distribution",
# 		"logo": "/assets/smartbuy_distribution/logo.png",
# 		"title": "Smartbuy Distribution",
# 		"route": "/smartbuy_distribution",
# 		"has_permission": "smartbuy_distribution.api.permission.has_app_permission"
# 	}
# ]

# Includes in <head>
# ------------------

# include js, css files in header of desk.html
# app_include_css = "/assets/smartbuy_distribution/css/smartbuy_distribution.css"
# app_include_js = "/assets/smartbuy_distribution/js/smartbuy_distribution.js"

# include js, css files in header of web template
# web_include_css = "/assets/smartbuy_distribution/css/smartbuy_distribution.css"
# web_include_js = "/assets/smartbuy_distribution/js/smartbuy_distribution.js"

# include custom scss in every website theme (without file extension ".scss")
# website_theme_scss = "smartbuy_distribution/public/scss/website"

# include js, css files in header of web form
# webform_include_js = {"doctype": "public/js/doctype.js"}
# webform_include_css = {"doctype": "public/css/doctype.css"}

# include js in page
# page_js = {"page" : "public/js/file.js"}

# include js in doctype views
# doctype_js = {"doctype" : "public/js/doctype.js"}
# doctype_list_js = {"doctype" : "public/js/doctype_list.js"}
# doctype_tree_js = {"doctype" : "public/js/doctype_tree.js"}
# doctype_calendar_js = {"doctype" : "public/js/doctype_calendar.js"}

# Svg Icons
# ------------------
# include app icons in desk
# app_include_icons = "smartbuy_distribution/public/icons.svg"

# Home Pages
# ----------

# application home page (will override Website Settings)
# home_page = "login"

# website user home page (by Role)
# role_home_page = {
# 	"Role": "home_page"
# }

# Generators
# ----------

# automatically create page for each record of this doctype
# website_generators = ["Web Page"]

# Jinja
# ----------

# add methods and filters to jinja environment
# jinja = {
# 	"methods": "smartbuy_distribution.utils.jinja_methods",
# 	"filters": "smartbuy_distribution.utils.jinja_filters"
# }

# Installation
# ------------

# before_install = "smartbuy_distribution.install.before_install"
# after_install = "smartbuy_distribution.install.after_install"

# Uninstallation
# ------------

# before_uninstall = "smartbuy_distribution.uninstall.before_uninstall"
# after_uninstall = "smartbuy_distribution.uninstall.after_uninstall"

# Integration Setup
# ------------------
# To set up dependencies/integrations with other apps
# Name of the app being installed is passed as an argument

# before_app_install = "smartbuy_distribution.utils.before_app_install"
# after_app_install = "smartbuy_distribution.utils.after_app_install"

# Integration Cleanup
# -------------------
# To clean up dependencies/integrations with other apps
# Name of the app being uninstalled is passed as an argument

# before_app_uninstall = "smartbuy_distribution.utils.before_app_uninstall"
# after_app_uninstall = "smartbuy_distribution.utils.after_app_uninstall"

# Desk Notifications
# ------------------
# See frappe.core.notifications.get_notification_config

# notification_config = "smartbuy_distribution.notifications.get_notification_config"

# Awesome Bar
# -----------
# Extra search results: list of dicts with label, description, route, index.
# route: ["List", "ToDo"], "/desk/docs/some/page", or "https://example.com"
# awesomebar_search = ["smartbuy_distribution.search.awesomebar_results"]

# Permissions
# -----------
# Permissions evaluated in scripted ways

# permission_query_conditions = {
# 	"Event": "frappe.desk.doctype.event.event.get_permission_query_conditions",
# }
#
# has_permission = {
# 	"Event": "frappe.desk.doctype.event.event.has_permission",
# }

# DocType Class
# ---------------
# Override standard doctype classes

# override_doctype_class = {
# 	"ToDo": "custom_app.overrides.CustomToDo"
# }

# Document Events
# ---------------
# Hook on document methods and events

doc_events = {
    "Opportunity": {
        "validate": "smartbuy_distribution.Opportunity.validate_followup_date"
    }
}

# Scheduled Tasks
# ---------------

# scheduler_events = {
# 	"all": [
# 		"smartbuy_distribution.tasks.all"
# 	],
# 	"daily": [
# 		"smartbuy_distribution.tasks.daily"
# 	],
# 	"hourly": [
# 		"smartbuy_distribution.tasks.hourly"
# 	],
# 	"weekly": [
# 		"smartbuy_distribution.tasks.weekly"
# 	],
# 	"monthly": [
# 		"smartbuy_distribution.tasks.monthly"
# 	],
# }

# Testing
# -------

# before_tests = "smartbuy_distribution.install.before_tests"

# Overriding Methods
# ------------------------------
#
# override_whitelisted_methods = {
# 	"frappe.desk.doctype.event.event.get_events": "smartbuy_distribution.event.get_events"
# }
#
# each overriding function accepts a `data` argument;
# generated from the base implementation of the doctype dashboard,
# along with any modifications made in other Frappe apps
# override_doctype_dashboards = {
# 	"Task": "smartbuy_distribution.task.get_dashboard_data"
# }

# exempt linked doctypes from being automatically cancelled
#
# auto_cancel_exempted_doctypes = ["Auto Repeat"]

# Ignore links to specified DocTypes when deleting documents
# -----------------------------------------------------------

# ignore_links_on_delete = ["Communication", "ToDo"]

# Request Events
# ----------------
# before_request = ["smartbuy_distribution.utils.before_request"]
# after_request = ["smartbuy_distribution.utils.after_request"]

# Job Events
# ----------
# before_job = ["smartbuy_distribution.utils.before_job"]
# after_job = ["smartbuy_distribution.utils.after_job"]

# User Data Protection
# --------------------

# user_data_fields = [
# 	{
# 		"doctype": "{doctype_1}",
# 		"filter_by": "{filter_by}",
# 		"redact_fields": ["{field_1}", "{field_2}"],
# 		"partial": 1,
# 	},
# 	{
# 		"doctype": "{doctype_2}",
# 		"filter_by": "{filter_by}",
# 		"partial": 1,
# 	},
# 	{
# 		"doctype": "{doctype_3}",
# 		"strict": False,
# 	},
# 	{
# 		"doctype": "{doctype_4}"
# 	}
# ]

# Authentication and authorization
# --------------------------------

# auth_hooks = [
# 	"smartbuy_distribution.auth.validate"
# ]

# Automatically update python controller files with type annotations for this app.
# export_python_type_annotations = True

# default_log_clearing_doctypes = {
# 	"Logging DocType Name": 30  # days to retain logs
# }

# Translation
# ------------
# List of apps whose translatable strings should be excluded from this app's translations.
# ignore_translatable_strings_from = []

# Scope exports to assessment configuration on the SmartBuy site.
fixtures = [
    {
        "dt": "Role",
        "filters": [['name', 'in', ['Management']]],
    },
    {
        "dt": "Customer Group",
        "filters": [['name', 'in', ['Corporate Customer', 'Institutional Customer', 'Retail Customer', 'Wholesale Dealer']]],
    },
    {
        "dt": "Supplier Group",
        "filters": [['name', 'in', ['Computer and Accessories Suppliers', 'Electronic Suppliers', 'Home Appliance Suppliers',
                       'Office Equipment Suppliers']]],
    },
    {
        "dt": "Item Group",
        "filters": [['name', 'in', ['Electronics', 'Home Appliances', 'Office Equipments']]],
    },
    {
        "dt": "Lead Source",
        "filters": [['name', 'in', ['Direct Sales', 'Email', 'Existing Customer', 'Marketing Campaigns', 'Social Media',
                       'Telephone', 'Website']]],
    },
    {
        "dt": "Opportunity Lost Reason",
        "filters": [['name', 'in', ['Compitetor selected', 'Delivery lead time too long', 'Payment terms not accepted',
                       'Price is to High', 'Product specifications mismatch', 'Requirement cancelled']]],
    },
    {
        "dt": "Price List",
        "filters": [['name', 'in', ['Wholesale Selling']]],
    },
    {
        "dt": "Payment Term",
        "filters": [['name', 'in', ['Net 30']]],
    },
    {
        "dt": "Payment Terms Template",
        "filters": [['name', 'in', ['SmartBuy Net 30']]],
    },
    {
        "dt": "Pricing Rule",
        "filters": [['name', 'in', ['PRLE-0001']]],
    },
    {
        "dt": "Custom Field",
        "filters": [['name', 'in', ['Lead-custom_customer_category', 'Opportunity-custom_next_followup_date',
                       'Purchase Order-workflow_state', 'Quotation-workflow_state',
                       'Supplier Quotation-custom_review_completed']]],
    },
    {
        "dt": "Property Setter",
        "filters": [['name', 'in', ['Lead-main-field_order', 'Opportunity-main-field_order',
                       'Supplier Quotation-main-field_order']]],
    },
    {
        "dt": "Workflow",
        "filters": [['name', 'in', ['SmartBuy Purchase Order Approval', 'SmartBuy Quotation Approval']]],
    },
    {
        "dt": "Workflow State",
        "filters": [['name', 'in', ['Approved', 'Draft', 'Pending Executive Approval', 'Pending Management Approval',
                       'Pending Purchase Manager Approval', 'Pending Sales Manager Approval',
                       'Returned for Correction']]],
    },
    {
        "dt": "Workflow Action Master",
        "filters": [['name', 'in', ['Approve', 'Return for Correction', 'Revise', 'Send for Executive Approval',
                       'Send to Management', 'Send to Purchase Manager', 'Send to Sales Manager']]],
    },
    {
        "dt": "Assignment Rule",
        "filters": [['name', 'in', ['SmartBuy Direct Sales Assignment', 'SmartBuy Lead Assignment']]],
    },
    {
        "dt": "Number Card",
        "filters": [['name', 'in', ['SmartBuy Purchase Orders Pending Approval', 'SmartBuy Quotations Pending Approval',
                       'SmartBuy Supplier Quotations Pending Review', 'SmartBuy Total Leads',
                       'SmartBuy Total Quotations', 'SmartBuy Total Sales Orders', 'SmartBuy Total Suppliers']]],
    },
    {
        "dt": "Dashboard Chart",
        "filters": [['name', 'in', ['SmartBuy Opportunities by Status']]],
    },
    {
        "dt": "Dashboard",
        "filters": [['name', 'in', ['SmartBuy Overview']]],
    },
    {
        "dt": "Report",
        "filters": [['name', 'in', ['SmartBuy Pending Opportunity Follow-ups.']]],
    },
    {
        "dt": "Custom Role",
        "filters": [['report', '=', 'SmartBuy Monthly Sales Commission']],
    },
    {
        "dt": "Custom DocPerm",
        "filters": [['parent', 'in', ['Quotation', 'Purchase Order', 'Sales Invoice', 'Report', 'Address']]],
    },
]
