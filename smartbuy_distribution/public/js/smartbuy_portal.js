(() => {
	"use strict";

	const root = document.querySelector(".smartbuy-portal");
	if (!root) return;

	const authenticated = root.dataset.authenticated === "1";
	const publicHome = document.querySelector("#public-home");
	const authenticatedHome = document.querySelector("#authenticated-home");
	const globalTools = document.querySelector("#portal-global-tools");
	const loginLink = document.querySelector("#portal-login");
	const userLabel = document.querySelector("#portal-user");
	const avatar = document.querySelector("#portal-avatar");
	const nav = document.querySelector("#workspace-nav");
	const content = document.querySelector("#workspace-content");
	const alertBox = document.querySelector("#portal-alert");
	const profileButton = document.querySelector("#portal-profile-button");
	const profileMenu = document.querySelector("#portal-profile-menu");
	const searchInput = document.querySelector("#portal-global-search");
	const searchResults = document.querySelector("#portal-search-results");
	const menuToggle = document.querySelector("#portal-menu-toggle");
	const sidebar = document.querySelector("#portal-sidebar");
	const user = frappe.boot?.user || {};
	const roles = new Set();
	const userName = user.name || root.dataset.user;
	let isAdministrator = false;
	let currentView = { type: "workspace", workspace: "overview" };
	let lastDataRefresh = Date.now();
	let workspaceLoadPromise = null;
	let requestedWorkspace = null;
	let viewSequence = 0;
	let focusRefreshPromise = null;
	const pricingRequestSequence = new WeakMap();
	const quotationRefreshSequence = new WeakMap();
	const searchableReadPermission = new Map();
	// Keep navigation descriptors in tab history. Draft values stay in memory.
	const editorDrafts = new Map();
	const sameRoute = (a, b) => JSON.stringify(a) === JSON.stringify(b);
	const beginView = (view) => {
		const { refresh, ...descriptor } = view;
		const route = { workspace: currentWorkspace, ...descriptor };
		const previous = history.state?.smartbuy;
		if (!previous || previous.user !== userName) {
			history.replaceState({ smartbuy: { user: userName, route } }, "");
		} else if (!sameRoute(previous.route, route)) {
			history.pushState({ smartbuy: { user: userName, route } }, "");
		}
		viewSequence += 1;
		currentView = { ...view, sequence: viewSequence };
		return viewSequence;
	};
	const updateRoute = (changes) => {
		const previous = history.state?.smartbuy;
		if (!previous || previous.user !== userName) return;
		history.replaceState({
			...history.state,
			smartbuy: { ...previous, route: { ...previous.route, ...changes } },
		}, "");
	};
	const replaceRoute = (route) => {
		history.replaceState({ smartbuy: { user: userName, route: { workspace: currentWorkspace, ...route } } }, "");
	};
	const isCurrentView = (sequence) => viewSequence === sequence;

	const workspaces = [
		{ id: "overview", label: "Overview", icon: "⌂", roles: [] },
		{ id: "crm", label: "CRM & Follow-up", icon: "◎", roles: ["Sales User", "Sales Manager", "Management"] },
		{ id: "selling", label: "Selling", icon: "↗", roles: ["Sales User", "Sales Manager", "Management", "Accounts User", "Accounts Manager", "Fulfillment User", "Stock User", "Delivery User"] },
		{ id: "buying", label: "Buying", icon: "⇄", roles: ["Purchase User", "Purchase Manager", "Management", "Purchase Master Manager"] },
		{ id: "management", label: "Management", icon: "◫", roles: ["Sales Manager", "Purchase Manager", "Management", "Accounts Manager", "Accounts User"] },
		{ id: "admin", label: "Administration", icon: "⚙", roles: ["System Manager", "Administrator"] },
	];

	const cardDefinitions = [
		{ name: "SmartBuy Total Leads", label: "Total Leads", group: "crm", doctype: "Lead" },
		{ name: "SmartBuy Total Quotations", label: "Total Quotations", group: "selling", doctype: "Quotation" },
		{ name: "SmartBuy Quotations Pending Approval", label: "Quotations Pending Approval", group: "selling", doctype: "Quotation" },
		{ name: "SmartBuy Total Sales Orders", label: "Total Sales Orders", group: "selling", doctype: "Sales Order" },
		{ name: "SmartBuy Total Suppliers", label: "Total Suppliers", group: "buying", doctype: "Supplier" },
		{ name: "SmartBuy Supplier Quotations Pending Review", label: "Supplier Quotations Pending Review", group: "buying", doctype: "Supplier Quotation" },
		{ name: "SmartBuy Purchase Orders Pending Approval", label: "Purchase Orders Pending Approval", group: "buying", doctype: "Purchase Order" },
	];

	const reportToday = frappe.datetime?.get_today?.() || new Date().toISOString().slice(0, 10);
	const analyticsReportFilters = {
		"Sales Analytics": [
			{ fieldname: "tree_type", label: "Group by", fieldtype: "Select", options: ["Customer Group", "Customer", "Item Group", "Item", "Territory", "Order Type", "Project"], default: "Customer Group", reqd: true },
			{ fieldname: "entity", label: "Entity names (comma-separated)", fieldtype: "Data", default: "" },
			{ fieldname: "doc_type", label: "Based on", fieldtype: "Select", options: ["Sales Order", "Delivery Note", "Sales Invoice"], default: "Sales Invoice", reqd: true },
			{ fieldname: "value_quantity", label: "Value or quantity", fieldtype: "Select", options: ["Value", "Quantity"], default: "Value", reqd: true },
			{ fieldname: "from_date", label: "From date", fieldtype: "Date", default: `${reportToday.slice(0, 4)}-01-01`, reqd: true },
			{ fieldname: "to_date", label: "To date", fieldtype: "Date", default: reportToday, reqd: true },
			{ fieldname: "company", label: "Company", fieldtype: "Data", default: frappe.boot?.sysdefaults?.company || "", reqd: true },
			{ fieldname: "range", label: "Period", fieldtype: "Select", options: ["Weekly", "Monthly", "Quarterly", "Yearly"], default: "Monthly", reqd: true },
			{ fieldname: "curves", label: "Chart series", fieldtype: "Select", options: ["all", "non-zeros", "total"], default: "all", reqd: true },
			{ fieldname: "show_aggregate_value_from_subsidiary_companies", label: "Include subsidiary companies", fieldtype: "Check", default: 0 },
		],
		"Purchase Analytics": [
			{ fieldname: "tree_type", label: "Group by", fieldtype: "Select", options: ["Supplier Group", "Supplier", "Item Group", "Item"], default: "Supplier", reqd: true },
			{ fieldname: "entity", label: "Entity names (comma-separated)", fieldtype: "Data", default: "" },
			{ fieldname: "doc_type", label: "Based on", fieldtype: "Select", options: ["Purchase Order", "Purchase Receipt", "Purchase Invoice"], default: "Purchase Invoice", reqd: true },
			{ fieldname: "value_quantity", label: "Value or quantity", fieldtype: "Select", options: ["Value", "Quantity"], default: "Value", reqd: true },
			{ fieldname: "from_date", label: "From date", fieldtype: "Date", default: `${reportToday.slice(0, 4)}-01-01`, reqd: true },
			{ fieldname: "to_date", label: "To date", fieldtype: "Date", default: reportToday, reqd: true },
			{ fieldname: "company", label: "Company", fieldtype: "Data", default: frappe.boot?.sysdefaults?.company || "", reqd: true },
			{ fieldname: "range", label: "Period", fieldtype: "Select", options: ["Weekly", "Monthly", "Quarterly", "Yearly"], default: "Monthly", reqd: true },
			{ fieldname: "curves", label: "Chart series", fieldtype: "Select", options: ["select", "all", "non-zeros", "total"], default: "select", reqd: true },
		],
	};

	const recordDefinitions = {
		Lead: ["name", "lead_name", "company_name", "source", "status", "custom_customer_category", "modified"],
		Opportunity: ["name", "party_name", "opportunity_owner", "status", "transaction_date", "custom_next_followup_date", "modified"],
		Customer: ["name", "customer_name", "customer_group", "territory", "modified"],
		Contact: ["name", "first_name", "last_name", "email_id", "phone", "modified"],
		Quotation: ["name", "party_name", "transaction_date", "valid_till", "grand_total", "workflow_state", "status"],
		"Sales Order": ["name", "customer_name", "transaction_date", "delivery_date", "grand_total", "per_delivered", "per_billed", "status"],
		"Delivery Note": ["name", "customer_name", "posting_date", "grand_total", "status"],
		"Sales Invoice": ["name", "customer_name", "posting_date", "grand_total", "outstanding_amount", "status"],
		"Purchase Invoice": ["name", "supplier", "posting_date", "grand_total", "outstanding_amount", "status"],
		Supplier: ["name", "supplier_name", "supplier_group", "supplier_type", "modified"],
		"Material Request": ["name", "transaction_date", "material_request_type", "status", "company"],
		"Request for Quotation": ["name", "transaction_date", "status", "company"],
		"Supplier Quotation": ["name", "supplier", "transaction_date", "valid_till", "grand_total", "custom_review_completed", "status"],
		"Purchase Order": ["name", "supplier", "transaction_date", "grand_total", "workflow_state", "status"],
		"Purchase Receipt": ["name", "supplier", "posting_date", "grand_total", "status"],
		"Payment Entry": ["name", "payment_type", "party_type", "party", "posting_date", "paid_amount", "received_amount", "docstatus"],
		Item: ["name", "item_name", "item_group", "stock_uom", "is_stock_item", "disabled"],
		Warehouse: ["name", "warehouse_name", "company", "is_group", "disabled"],
		"Stock Entry": ["name", "posting_date", "stock_entry_type", "from_warehouse", "to_warehouse", "docstatus"],
		"Stock Ledger Entry": ["name", "posting_date", "item_code", "warehouse", "actual_qty", "voucher_type", "voucher_no"],
		Account: ["name", "account_name", "account_type", "company", "is_group", "disabled"],
		"Journal Entry": ["name", "posting_date", "voucher_type", "total_debit", "total_credit", "docstatus"],
	};

	const searchableCreateActions = [
		{ label: "New Lead", doctype: "Lead" },
		{ label: "New Opportunity", doctype: "Opportunity" },
		{ label: "New Customer", doctype: "Customer" },
		{ label: "New Contact", doctype: "Contact" },
		{ label: "New Quotation", doctype: "Quotation" },
		{ label: "New Sales Order", doctype: "Sales Order" },
		{ label: "New Sales Invoice", doctype: "Sales Invoice" },
		{ label: "New Supplier", doctype: "Supplier" },
		{ label: "New Material Request", doctype: "Material Request" },
		{ label: "New Request for Quotation", doctype: "Request for Quotation" },
		{ label: "New Supplier Quotation", doctype: "Supplier Quotation" },
		{ label: "New Purchase Order", doctype: "Purchase Order" },
		{ label: "New Purchase Receipt", doctype: "Purchase Receipt" },
		{ label: "New Purchase Invoice", doctype: "Purchase Invoice" },
		{ label: "New Payment Entry", doctype: "Payment Entry" },
	];

	const pageDefinitions = {
		crm: {
			title: "CRM & Follow-up",
			description: "Work with permitted customer enquiries and Opportunities. Follow-up activity is read from the existing SmartBuy report.",
			doctypes: ["Lead", "Opportunity", "Customer", "Contact"],
		},
		selling: {
			title: "Selling",
			description: "Review quotations, approvals, orders, delivery, billing, and collection using live ERPNext records.",
			doctypes: ["Quotation", "Sales Order", "Delivery Note", "Sales Invoice", "Payment Entry"],
		},
		buying: {
			title: "Buying",
			description: "Review suppliers, requests, supplier offers, purchase approvals, and receipts.",
			doctypes: ["Supplier", "Contact", "Material Request", "Request for Quotation", "Supplier Quotation", "Purchase Order", "Purchase Receipt", "Purchase Invoice"],
		},
		management: {
			title: "Management",
			description: "Configured SmartBuy metrics and reports, filtered by your ERPNext permissions.",
			doctypes: [],
		},
		admin: {
			title: "Administration",
			description: "Permission-checked Frappe configuration records and operational reports.",
			doctypes: ["User", "Role", "Workflow", "Report", "Number Card", "Dashboard Chart"],
			settings: ["System Settings", "Website Settings", "Global Defaults"],
		},
	};

	const formatLabel = (field) => field
		.replace(/_/g, " ")
		.replace(/\b\w/g, (letter) => letter.toUpperCase());

	const escapeHtml = (value) => String(value ?? "")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");

	const showAlert = (message, action = null) => {
		alertBox.replaceChildren();
		if (!message) {
			alertBox.hidden = true;
			return;
		}
		const text = document.createElement("span");
		text.textContent = message;
		alertBox.appendChild(text);
		if (action) {
			const button = document.createElement("button");
			button.type = "button";
			button.className = "portal-alert-action";
			button.textContent = action.label;
			button.addEventListener("click", action.onClick);
			alertBox.appendChild(button);
		}
		alertBox.hidden = false;
	};

	const isSessionExpired = (error) => {
		const exception = error?.responseJSON?.exc_type || error?.responseJSON?.exception || error?.exception || "";
		const message = error?.responseJSON?.message || error?.message || "";
		return error?.status === 401
			|| error?.response?.status === 401
			|| /AuthenticationError|NotLoggedInError|SessionExpired/i.test(exception)
			|| /session expired|not logged in|authentication required/i.test(message);
	};

	const call = async (method, args = {}) => {
		if (!window.frappe?.csrf_token) throw new Error("The signed-in ERPNext session is unavailable. Refresh and sign in again.");
		const body = new URLSearchParams();
		Object.entries(args).forEach(([key, value]) => {
			if (value === undefined) return;
			body.set(key, value !== null && typeof value === "object" ? JSON.stringify(value) : String(value));
		});
		const headers = new Headers({
			Accept: "application/json",
			"Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
			"X-Frappe-CMD": method,
			"X-Frappe-CSRF-Token": frappe.csrf_token,
		});
		try {
			const response = await fetch(`/api/method/${encodeURIComponent(method)}`, {
				method: "POST",
				credentials: "same-origin",
				headers,
				body,
			});
			const responseText = await response.text();
			let payload;
			try {
				payload = JSON.parse(responseText);
			} catch {
				payload = null;
			}
			if (!response.ok || payload?.exc_type || payload?.exception) {
				const error = new Error(payload?.message || `Request failed with status ${response.status}.`);
				error.status = response.status;
				error.response = { status: response.status };
				error.responseJSON = payload;
				error.responseText = responseText;
				throw error;
			}
			if (!payload) throw new Error("The server returned an unreadable response. Please retry.");
			if (payload.docs || payload.docinfo) window.frappe?.model?.sync?.(payload);
			return payload.message ?? payload.docs;
		} catch (error) {
			if (isSessionExpired(error)) {
				showAlert("Your session expired. Sign in again to continue.", {
					label: "Sign in",
					onClick: () => location.assign("/smartbuy-login?redirect-to=/smartbuy"),
				});
			}
			throw error;
		}
	};

	const hasPermission = async (doctype, permission, name = "") => {
		const result = await call("frappe.client.has_permission", {
			doctype,
			docname: name,
			perm_type: permission,
		});
		return result?.has_permission === true;
	};

	const canEditWorkflowDocument = (doctype, name, hasWritePermission) => {
		if (!hasWritePermission) return false;
		if (!name || !["Quotation", "Purchase Order"].includes(doctype)) return true;
		// Frappe's transitions API does not expose the current state's allow_edit role.
		// Fail closed for existing workflow documents rather than showing a Desk-locked Edit action.
		return false;
	};

	const permissionDenied = () => Object.assign(
		new Error("You don’t have permission to access this item."),
		{ status: 403 },
	);

	const canSearchDoctype = async (doctype) => {
		const cached = searchableReadPermission.get(doctype);
		if (cached && cached.expiresAt > Date.now()) return cached.allowed;
		const allowed = await hasPermission(doctype, "read");
		searchableReadPermission.set(doctype, { allowed, expiresAt: Date.now() + 60_000 });
		return allowed;
	};

	const hasWorkspace = (workspace) => isAdministrator
		|| workspace.roles.length === 0
		|| workspace.roles.some((role) => roles.has(role));

	const slugify = (text) => text.toLowerCase().replaceAll(" ", "-");

	const deskHref = (doctype, name = "") => {
		const path = `/app/${slugify(doctype)}`;
		return name ? `${path}/${encodeURIComponent(name)}` : path;
	};

	const isStatusField = (field) => ["status", "workflow_state", "followup_status", "activity_status"].includes(field);

	const statusClass = (value) => {
		const text = String(value || "").toLowerCase();
		if (/(approved|ordered|completed|active|delivered|paid|closed)/.test(text)) return "status-good";
		if (/(pending|overdue|returned|draft|open|due today|review)/.test(text)) return "status-warn";
		if (/(rejected|cancelled|inactive|expired|lost)/.test(text)) return "status-bad";
		return "";
	};

	const formatValue = (field, value) => {
		if (value === null || value === undefined || value === "") return "—";
		if (field === "custom_review_completed") return value ? "Complete" : "Pending review";
		if (["grand_total", "outstanding_amount", "paid_amount", "received_amount"].includes(field) && typeof value === "number") {
			return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);
		}
		if (field === "per_delivered" || field === "per_billed") return `${Number(value).toFixed(1)}%`;
		return String(value);
	};

	const getToday = () => frappe.datetime?.get_today?.() || new Date().toISOString().slice(0, 10);
	const getFutureDate = (days) => {
		const date = new Date(`${getToday()}T12:00:00`);
		date.setDate(date.getDate() + days);
		return date.toISOString().slice(0, 10);
	};

	const cardValue = async (definition) => {
		if (!await hasPermission("Number Card", "read", definition.name)) throw permissionDenied();
		const card = await call("frappe.client.get", { doctype: "Number Card", name: definition.name });
		const filters = JSON.parse(card.filters_json || "[]");
		const value = await call("frappe.desk.doctype.number_card.number_card.get_result", {
			doc: card,
			filters,
		});
		return { value, filters };
	};

	const renderMetricCards = async (target, group = null) => {
		const candidates = cardDefinitions.filter((card) => !group || card.group === group);
		const visible = [];
		for (const card of candidates) {
			try {
				if (await hasPermission("Number Card", "read", card.name)
					&& await canSearchDoctype(card.doctype)) visible.push(card);
			} catch (error) {
				if (!permissionError(error)) showAlert(`Could not check access to ${card.label}. ${errorMessage(error)}`);
			}
		}
		if (!visible.length) {
			target.innerHTML = emptyState("No metrics available", "No configured metrics are readable with your current permissions.");
			return;
		}
		target.innerHTML = `<div class="metric-grid">${visible.map((card, index) => `
			<button class="metric-card" type="button" data-card-index="${cardDefinitions.indexOf(card)}" aria-label="Open ${escapeHtml(card.label)}">
				<span class="metric-label">${escapeHtml(card.label)}</span>
				<strong class="metric-value" data-card-value="${cardDefinitions.indexOf(card)}">…</strong>
				<span class="metric-state" data-card-state="${cardDefinitions.indexOf(card)}">Loading configured count</span>
			</button>`).join("")}</div>`;

		let retryNeeded = false;
		await Promise.all(visible.map(async (card) => {
			const index = cardDefinitions.indexOf(card);
			const valueElement = target.querySelector(`[data-card-value="${index}"]`);
			const stateElement = target.querySelector(`[data-card-state="${index}"]`);
			try {
				const result = await cardValue(card);
				if (valueElement) valueElement.textContent = new Intl.NumberFormat("en-IN").format(Number(result.value || 0));
				if (stateElement) stateElement.textContent = "";
				card._filters = result.filters;
			} catch (error) {
				if (valueElement) valueElement.textContent = "—";
				if (stateElement) stateElement.textContent = permissionError(error) ? "Access restricted" : "Unavailable";
				if (valueElement) valueElement.closest(".metric-card")?.setAttribute("title", errorMessage(error));
				if (!permissionError(error)) retryNeeded = true;
			}
		}));
		if (retryNeeded && target.isConnected) {
			showAlert("Some metrics could not be loaded.", {
				label: "Retry",
				onClick: async (event) => {
					event.currentTarget.disabled = true;
					showAlert("");
					await renderMetricCards(target, group);
				},
			});
		}
	};

	const permissionError = (error) => {
		const exception = error?.responseJSON?.exception || error?.responseJSON?.exc_type || error?.exception || "";
		const message = error?.responseJSON?._server_messages || error?.responseJSON?.message || error?.message || "";
		return error?.status === 403
			|| error?.response?.status === 403
		|| /PermissionError/.test(exception)
		|| /permission|not permitted|not allowed|access denied/i.test(String(message));
	};

	const errorMessage = (error) => {
		if (permissionError(error)) return "You don’t have permission to access this item.";
		const source = error?.responseJSON?._server_messages
			?? error?.responseJSON?.message
			?? error?.responseText
			?? error?.message
			?? error?.exc
			?? error?.exception;
		const readable = (value) => {
			if (Array.isArray(value)) return value.map(readable).filter(Boolean).join(" ");
			if (value && typeof value === "object") {
				return readable(value._server_messages ?? value.message ?? value.exception ?? value.exc_type);
			}
			if (typeof value !== "string") return "";
			const text = value.trim();
			if (!text) return "";
			try {
				const parsed = JSON.parse(text);
				if (parsed !== value) return readable(parsed) || "The request could not be completed. Please retry.";
			} catch {}
			const clean = text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
			if (/^[\[{]/.test(clean)) return "The request could not be completed. Please retry.";
			if (/Invalid Request/i.test(clean)) return "The request was rejected. Check your session and try again.";
			if (/frappe\.(?:exceptions|model)\./i.test(clean)) return "The request could not be completed. Please retry.";
			return clean;
		};
		const message = readable(source) || "The request could not be completed. Please retry.";
		return message.length > 240 ? `${message.slice(0, 237)}…` : message;
	};

	const lookupErrorMessage = (error, dependency) => {
		if (!permissionError(error)) return errorMessage(error);
		const source = error?.responseJSON?._server_messages
			?? error?.responseJSON?.message
			?? error?.responseJSON?.exc_type
			?? error?.responseJSON?.exception
			?? error?.message;
		const readable = (value) => {
			if (Array.isArray(value)) return value.map(readable).filter(Boolean).join(" ");
			if (value && typeof value === "object") return readable(value.message ?? value._server_messages ?? value.exc_type);
			if (typeof value !== "string") return "";
			const text = value.trim();
			if (!text) return "";
			try {
				const parsed = JSON.parse(text);
				if (parsed !== value) return readable(parsed);
			} catch {}
			return text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
		};
		const serverMessage = readable(source);
		return `${serverMessage ? `Server: ${serverMessage.slice(0, 180)}. ` : ""}Required existing permission: ${dependency}.`;
	};

	const emptyState = (title, message) => `
		<div class="empty-state"><strong>${escapeHtml(title)}</strong>${escapeHtml(message)}</div>`;

	const isNumericColumn = (fieldname, value) =>
		/(?:amount|rate|total|qty|quantity|outstanding|paid|received|commission|percent|margin|balance|price|delivered|billed)/i.test(fieldname)
		&& value !== null
		&& value !== undefined
		&& value !== "";

	const buildTable = (doctype, rows, columns) => {
		if (!rows.length) return emptyState("No matching records", "There are no records visible in this view under your current permissions.");
		const headings = columns.map((field) => `<th scope="col" class="${isNumericColumn(field, 0) ? "numeric-cell" : ""}">${escapeHtml(formatLabel(field))}</th>`).join("");
		const body = rows.map((row) => {
			const cells = columns.map((field) => {
				const value = row[field];
				const formatted = escapeHtml(formatValue(field, value));
				if (field === "name" && value) {
					return `<td><button class="table-action record-name-link" type="button" aria-label="View ${escapeHtml(doctype)} ${escapeHtml(value)}"
						data-record-doctype="${escapeHtml(doctype)}" data-record-name="${escapeHtml(value)}">${formatted}</button></td>`;
				}
				return `<td class="${isNumericColumn(field, value) ? "numeric-cell" : ""}">${isStatusField(field) ? `<span class="status-pill ${statusClass(value)}">${formatted}</span>` : formatted}</td>`;
			}).join("");
			const name = escapeHtml(row.name);
			const reportAction = doctype === "Report"
				? `<button class="table-action" type="button" data-open-report="${name}">Open report</button>`
				: "";
			const chartAction = doctype === "Dashboard Chart"
				? `<button class="table-action" type="button" data-open-chart="${name}">Open chart</button>`
				: "";
			const metricAction = doctype === "Number Card" && cardDefinitions.some((card) => card.name === row.name)
				? `<button class="table-action" type="button" data-card-name="${name}">View metric</button>`
				: "";
			return `<tr>${cells}<td>
				<button class="table-action" type="button" aria-label="View ${escapeHtml(doctype)} ${name}" data-record-doctype="${escapeHtml(doctype)}" data-record-name="${name}">View</button>
				${reportAction}${chartAction}${metricAction}
			</td></tr>`;
		}).join("");
		return `<div class="data-table-wrap"><table class="data-table">
			<thead><tr>${headings}<th scope="col">Actions</th></tr></thead><tbody>${body}</tbody>
		</table></div>`;
	};

	const getRecords = (doctype, filters = [], fields = null, pageLength = 12, limitStart = 0, orderBy = "modified desc", orFilters = []) => call("frappe.client.get_list", {
		doctype,
		fields: fields || recordDefinitions[doctype] || ["name", "modified"],
		filters,
		or_filters: orFilters,
		order_by: orderBy,
		limit_start: limitStart,
		limit_page_length: pageLength,
	});

	const buildRfqListFilters = (values, permittedFields) => {
		const allowed = new Set(permittedFields);
		const filters = [];
		for (const fieldname of ["status", "vendor", "company"]) {
			if (allowed.has(fieldname) && values[fieldname]) {
				filters.push(["Request for Quotation", fieldname, "=", values[fieldname]]);
			}
		}
		for (const fieldname of ["transaction_date", "schedule_date"]) {
			if (!allowed.has(fieldname)) continue;
			if (values[`${fieldname}_from`]) filters.push(["Request for Quotation", fieldname, ">=", values[`${fieldname}_from`]]);
			if (values[`${fieldname}_to`]) filters.push(["Request for Quotation", fieldname, "<=", values[`${fieldname}_to`]]);
		}
		return filters;
	};

	const section = (title, description, body, action = "") => `
		<section class="section-card">
			<div class="section-heading">
				<div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(description)}</p></div>
				${action}
			</div>
			${body}
		</section>`;

	const deskAction = (doctype) => `<a class="button button-light" href="${escapeHtml(deskHref(doctype))}">Open ${escapeHtml(doctype)} in Desk</a>`;

	const renderQuickActions = async (workspace, sequence) => {
		const doctypes = pageDefinitions[workspace]?.doctypes || [];
		let permissions;
		try {
			permissions = await Promise.all(doctypes.map((doctype) => hasPermission(doctype, "create")));
		} catch (error) {
			if (isCurrentView(sequence)) showAlert(`Create permissions could not be checked. ${errorMessage(error)}`);
			return;
		}
		if (!isCurrentView(sequence)) return;
		const actions = doctypes.filter((doctype, index) => permissions[index]).map((doctype) =>
			`<button class="button button-light" type="button" data-portal-doctype="${escapeHtml(doctype)}">New ${escapeHtml(doctype)}</button>`).join("");
		if (!actions) return;
		content.insertAdjacentHTML("beforeend", section(
			"Create a record",
			"New actions appear only when Frappe confirms create permission; server validation still applies on save.",
			`<div class="portal-action-toolbar">${actions}</div>`,
		));
	};

	const renderAdminSettings = async (settings, sequence) => {
		const accessible = [];
		const failures = [];
		for (const doctype of settings || []) {
			if (!isCurrentView(sequence)) return;
			try {
				if (await hasPermission(doctype, "read", doctype)) accessible.push(doctype);
			} catch (error) {
				failures.push(`${doctype}: ${errorMessage(error)}`);
			}
			if (!isCurrentView(sequence)) return;
		}
		const actions = accessible.map((doctype) => `
			<button class="button button-light" type="button" data-singleton-doctype="${escapeHtml(doctype)}">${escapeHtml(doctype)}</button>`).join("");
		content.insertAdjacentHTML("beforeend", section(
			"Settings",
			failures.length ? `Some setting checks failed: ${failures.join(" · ")}` : "Open settings using the existing Frappe permission and save APIs.",
			actions || emptyState(failures.length ? "Settings unavailable" : "No settings available", failures.length ? "Could not verify access to some settings." : "No configured setting documents are readable by this user."),
		));
	};

	const renderAnalyticsEntry = async (reportName, title, sequence) => {
		if (!isCurrentView(sequence)) return;
		try {
			await call("frappe.desk.query_report.get_script", { report_name: reportName });
		} catch (error) {
			if (!permissionError(error) && isCurrentView(sequence)) {
				showAlert(`${reportName} is unavailable. ${errorMessage(error)}`);
			}
			return;
		}
		if (!isCurrentView(sequence)) return;
		content.insertAdjacentHTML("beforeend", section(
			title,
			"Open the saved report in SmartBuy with editable, temporary view filters.",
			`<button class="button button-light" type="button" data-open-report="${escapeHtml(reportName)}">Open ${escapeHtml(title)}</button>`,
		));
	};

	const loadMetaBundle = async (doctype) => {
		const bundle = await call("frappe.desk.form.load.getdoctype", { doctype });
		const docs = Array.isArray(bundle) ? bundle : [];
		const meta = docs.find((doc) => doc.name === doctype);
		if (!meta) throw new Error(`Metadata for ${doctype} is unavailable.`);
		return { meta, docs };
	};

	const fieldPermission = (meta, field, permission, doc) => {
		const level = Number(field.permlevel || 0);
		if (isAdministrator) return true;
		return (meta.permissions || []).some((rule) =>
			roles.has(rule.role)
			&& Number(rule.permlevel || 0) === level
			&& Boolean(rule[permission])
			&& (!rule.if_owner || doc.owner === userName));
	};

	const permittedListFields = async (doctype, requestedFields) => {
		const { meta } = await loadMetaBundle(doctype);
		const allowed = requestedFields.filter((fieldname) => {
			if (["name", "modified"].includes(fieldname)) return true;
			const field = (meta.fields || []).find((candidate) => candidate.fieldname === fieldname);
			return field && fieldPermission(meta, field, "read", {});
		});
		return allowed.includes("name") ? allowed : ["name", ...allowed];
	};

	const renderFieldControl = (field, value, editable, childIndex = null, dynamicLinkDoctype = "", forceRequired = false, parentDoctype = "", tableName = "") => {
		const fieldName = escapeHtml(field.fieldname);
		const editKey = !editable
			? ""
			: childIndex === null
				? `data-editor-field="${fieldName}"`
				: `data-child-field="${fieldName}" data-child-index="${childIndex}"`;
		const displayKey = childIndex === null
			? `data-field-display="${fieldName}"`
			: `data-field-display="${fieldName}" data-field-row-index="${childIndex}"`;
		const key = `${editKey} ${displayKey}`.trim();
		const label = escapeHtml(field.label || formatLabel(field.fieldname));
		const requiredField = Boolean(field.reqd || forceRequired);
		const required = editable && requiredField ? "required" : "";
		const readonly = editable ? "" : "readonly";
		const disabled = editable ? "" : "disabled";
		let rawInputValue = value ?? field.default ?? "";
		if (field.fieldtype === "Date" && ["Today", "__today"].includes(rawInputValue)) rawInputValue = getToday();
		if (field.fieldtype === "Datetime" && ["Now", "__now"].includes(rawInputValue)) {
			rawInputValue = frappe.datetime?.now_datetime?.() || new Date().toISOString().slice(0, 16).replace("T", " ");
		}
		const inputValue = field.fieldtype === "Datetime" && rawInputValue
			? String(rawInputValue).replace(" ", "T").slice(0, 16)
			: field.fieldtype === "Time" && rawInputValue
				? String(rawInputValue).match(/(?:^|[T\s])(\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?$/)?.[1] ?? rawInputValue
			: rawInputValue;
		const typeMap = {
			Date: "date",
			Datetime: "datetime-local",
			Time: "time",
			Int: "number",
			Float: "number",
			Currency: "number",
			Percent: "number",
			Duration: "number",
		};
		let control = "";
		if (field.fieldtype === "Check") {
			const checked = inputValue === true || inputValue === 1 || ["1", "true", "yes"].includes(String(inputValue).toLowerCase());
			control = `<input type="checkbox" ${key} ${checked ? "checked" : ""} ${disabled}>`;
		} else if (field.fieldtype === "Select") {
			const options = String(field.options || "").split("\n").filter((option) => option !== "");
			control = `<select ${key} ${required} ${disabled}><option value="">Choose…</option>${options.map((option) =>
				`<option value="${escapeHtml(option)}" ${String(inputValue) === option ? "selected" : ""}>${escapeHtml(option)}</option>`).join("")}</select>`;
		} else if (["Text", "Small Text", "Long Text", "Code", "HTML Editor"].includes(field.fieldtype)) {
			control = `<textarea ${key} ${required} ${readonly}>${escapeHtml(inputValue)}</textarea>`;
		} else {
			const inputType = typeMap[field.fieldtype] || "text";
			const step = field.fieldtype === "Time"
				? 'step="1"'
				: ["Int", "Float", "Currency", "Percent", "Duration"].includes(field.fieldtype) ? 'step="any"' : "";
			const linkDoctype = field.fieldtype === "Dynamic Link" ? dynamicLinkDoctype : field.options;
			const isLink = ["Link", "Dynamic Link"].includes(field.fieldtype);
			const suggestionId = `link-options-${tableName || parentDoctype}-${fieldName}-${childIndex ?? "parent"}`;
			const linkQuery = isLink
				&& childIndex !== null
				&& field.fieldtype === "Link"
				&& field.fieldname === "uom"
				&& field.options === "UOM"
				? "erpnext.controllers.queries.get_item_uom_query"
				: "";
			const linkAttributes = isLink && editable
				? `data-link-suggestion-id="${escapeHtml(suggestionId)}"
					data-link-doctype="${escapeHtml(linkDoctype || "")}"
					data-link-filters="${escapeHtml(field.link_filters || "[]")}"
					${linkQuery ? `data-link-query="${escapeHtml(linkQuery)}" data-link-query-parent="item_code"` : ""}
					${field.fieldtype === "Dynamic Link" ? `data-link-options-field="${escapeHtml(field.options)}"` : ""}
					role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded="false"
					aria-controls="${escapeHtml(suggestionId)}"`
				: "";
			control = isLink && editable
				? `<span class="portal-link-control">
					<input type="${inputType}" ${key} value="${escapeHtml(inputValue)}" ${required} ${readonly} ${step} ${linkAttributes}>
					<div id="${escapeHtml(suggestionId)}" class="portal-link-suggestions" role="listbox" hidden></div>
				</span>`
				: `<input type="${inputType}" ${key} value="${escapeHtml(inputValue)}" ${required} ${readonly} ${step}>`;
		}
		return `<label class="portal-field"><span>${label}${requiredField ? " *" : ""}</span>${control}</label>`;
	};

	const renderEditorBody = (doc, meta, bundle, canWrite) => {
		const controls = [];
		for (const field of meta.fields || []) {
			if (field.hidden || field.fieldtype === "Section Break" || field.fieldtype === "Column Break" || field.fieldtype === "Tab Break") continue;
			if (!fieldPermission(meta, field, "read", doc)) continue;
			if (field.fieldtype === "Table") {
				const childMeta = bundle.find((candidate) => candidate.name === field.options);
				if (!childMeta) continue;
				const rows = Array.isArray(doc[field.fieldname]) ? doc[field.fieldname] : [];
				const canEditRows = canWrite && !field.read_only && (doc.docstatus !== 1 || field.allow_on_submit);
				const rowFields = (childMeta.fields || []).filter((childField) =>
					!childField.hidden
					&& childField.fieldtype !== "Section Break"
					&& childField.fieldtype !== "Column Break"
					&& childField.fieldtype !== "Tab Break"
					&& fieldPermission(meta, childField, "read", doc)
					&& !["Table", "Button", "HTML", "Attach", "Attach Image", "Signature", "Password"].includes(childField.fieldtype));
				if (!rowFields.length) continue;
				const itemCodeField = rowFields.find((candidate) => candidate.fieldname === "item_code"
					&& candidate.fieldtype === "Link" && candidate.options === "Item");
				if (itemCodeField) {
					const preferredColumns = ["item_code", "item_name", "description", "qty", "uom", "conversion_factor", "warehouse", "rate", "amount"];
					const itemFields = preferredColumns.map((fieldname) => rowFields.find((candidate) => candidate.fieldname === fieldname)).filter(Boolean);
					const selectedFields = [...new Set([...itemFields, ...rowFields.filter((candidate) => candidate.in_list_view)])];
					const gridRows = rows.map((row, index) => `
						<tr><td>${index + 1}</td>${selectedFields.map((childField) => {
							const allowed = canEditRows
								&& !childField.read_only
								&& (doc.docstatus !== 1 || childField.allow_on_submit)
								&& fieldPermission(meta, childField, "write", doc);
							return `<td>${renderFieldControl(childField, row[childField.fieldname], allowed, index, row[childField.options], false, doc.doctype, field.fieldname)}</td>`;
						}).join("")}<td>${canEditRows
							? `<button class="table-action" type="button" data-remove-child="${escapeHtml(field.fieldname)}" data-child-index="${index}">Remove Row</button>`
							: ""}</td></tr>`).join("");
					controls.push(`<section class="portal-child-table portal-item-grid" data-child-table="${escapeHtml(field.fieldname)}">
						<div class="section-heading"><h3>${escapeHtml(field.label || field.options)}</h3>
							${canEditRows ? `<button class="button button-light" type="button" data-add-child="${escapeHtml(field.fieldname)}">Add Row</button>` : ""}
						</div>
						${rows.length
							? `<div class="data-table-wrap"><table class="data-table quotation-items-table"><thead><tr>
								<th scope="col">#</th>${selectedFields.map((childField) => `<th scope="col">${escapeHtml(childField.label || formatLabel(childField.fieldname))}</th>`).join("")}
								<th scope="col">Actions</th></tr></thead><tbody>${gridRows}</tbody></table></div>`
							: `<p class="empty-state">No items have been added.</p>`}
					</section>`);
					continue;
				}
				const rowHtml = rows.map((row, index) => `
					<fieldset class="portal-child-row">
						<legend>${escapeHtml(field.label || field.options)} ${index + 1}</legend>
						<div class="portal-form-grid">${rowFields.map((childField) => {
							const allowed = canEditRows
								&& !childField.read_only
								&& (doc.docstatus !== 1 || childField.allow_on_submit)
								&& fieldPermission(meta, childField, "write", doc);
							return renderFieldControl(childField, row[childField.fieldname], allowed, index, row[childField.options], false, doc.doctype, field.fieldname);
						}).join("")}</div>
						${canEditRows ? `<button class="table-action" type="button" data-remove-child="${escapeHtml(field.fieldname)}" data-child-index="${index}">Remove row</button>` : ""}
					</fieldset>`).join("");
				controls.push(`<section class="portal-child-table" data-child-table="${escapeHtml(field.fieldname)}">
					<div class="section-heading"><h3>${escapeHtml(field.label || field.options)}</h3>
						${canEditRows ? `<button class="button button-light" type="button" data-add-child="${escapeHtml(field.fieldname)}">Add row</button>` : ""}
					</div>
					${rowHtml || `<p class="empty-state">No rows have been added.</p>`}
				</section>`);
				continue;
			}
			if (["Button", "HTML", "Attach", "Attach Image", "Signature", "Password", "Table MultiSelect"].includes(field.fieldtype)) continue;
			const allowed = canWrite
				&& !field.read_only
				&& (doc.docstatus !== 1 || field.allow_on_submit)
				&& fieldPermission(meta, field, "write", doc);
			const forceRequired = doc.doctype === "Customer" && ["customer_group", "territory"].includes(field.fieldname);
			controls.push(renderFieldControl(field, doc[field.fieldname], allowed, null, doc[field.options], forceRequired));
		}
		return controls.join("");
	};

	const syncEditorValue = (input, doc) => {
		const value = input.type === "checkbox"
			? (input.checked ? 1 : 0)
			: input.type === "number"
				? (input.value === "" ? null : Number(input.value))
				: input.value;
		if (input.dataset.childField) {
			const index = Number(input.dataset.childIndex);
			const tableName = input.closest(".portal-child-table")?.dataset.childTable;
			if (tableName && doc[tableName]?.[index]) doc[tableName][index][input.dataset.childField] = value;
		} else if (input.dataset.editorField) {
			doc[input.dataset.editorField] = value;
		}
	};

	const syncDisplayedFields = (form, doc, tableName = null, rowIndex = null) => {
		form.querySelectorAll("[data-field-display]").forEach((input) => {
			const inputRowIndex = input.dataset.fieldRowIndex;
			const inputTable = input.closest(".portal-child-table")?.dataset.childTable || null;
			if (tableName) {
				if (inputTable !== tableName || Number(inputRowIndex) !== rowIndex) return;
			} else if (inputRowIndex !== undefined) {
				return;
			}
			const source = tableName ? doc[tableName]?.[rowIndex] : doc;
			const value = source?.[input.dataset.fieldDisplay];
			if (value === undefined) return;
			if (input.type === "checkbox") input.checked = Boolean(value);
			else input.value = value ?? "";
		});
	};

	const setupLinkInputs = (form, doc) => {
		const getRowDoc = (input) => {
			if (!input.dataset.childField) return doc;
			const tableName = input.closest(".portal-child-table")?.dataset.childTable;
			const row = doc[tableName]?.[Number(input.dataset.childIndex)];
			return row || doc;
		};
		const linkFilters = (input) => {
			const filters = {};
			const fieldDoc = getRowDoc(input);
			const parentDoc = fieldDoc === doc ? null : doc;
			const definitions = JSON.parse(input.dataset.linkFilters || "[]");
			definitions.forEach(([, fieldname, operator, rawValue]) => {
				let value = rawValue;
				if (typeof value === "string" && value.startsWith("eval:")) {
					value = frappe.utils.eval(value.slice(5), { doc: fieldDoc, parent: parentDoc, frappe });
				}
				filters[fieldname] = [operator, value];
			});
			return filters;
		};
		const setExpanded = (input, list, expanded) => {
			list.hidden = !expanded;
			input.setAttribute("aria-expanded", String(expanded));
			if (!expanded) input.removeAttribute("aria-activedescendant");
			else input.positionSuggestionList?.();
		};
		const selectOption = (input, option) => {
			input.value = option.dataset.linkValue;
			if (input.dataset.listFilter) input.dataset.linkSelectedValue = option.dataset.linkValue;
			input.lookupSequence = (input.lookupSequence || 0) + 1;
			input.skipNextLookup = true;
			setExpanded(input, input.suggestionList, false);
			input.dispatchEvent(new Event("input", { bubbles: true }));
			input.dispatchEvent(new Event("change", { bubbles: true }));
			input.focus();
		};
		const loadOptions = (input, query = input.value.trim()) => {
			clearTimeout(input.lookupTimer);
			const sequence = (input.lookupSequence || 0) + 1;
			input.lookupSequence = sequence;
			const list = input.suggestionList || input.closest(".portal-link-control")?.querySelector(".portal-link-suggestions");
			const doctype = input.dataset.linkDoctype;
			const queryMethod = input.dataset.linkQuery;
			const queryRow = queryMethod ? getRowDoc(input) : null;
			if (!list || !doctype) {
				if (list) setExpanded(input, list, false);
				return;
			}
			if (queryMethod && !queryRow?.item_code) {
				list.replaceChildren();
				setExpanded(input, list, false);
				return;
			}
			const inputValueAtRequest = input.value.trim();
			input.lookupTimer = setTimeout(async () => {
				try {
					const rows = await call("frappe.desk.search.search_link", {
						doctype,
						txt: query,
						page_length: 10,
						query: queryMethod || undefined,
						filters: queryMethod ? { item_code: queryRow.item_code } : linkFilters(input),
						reference_doctype: doc.doctype,
					});
					if (sequence !== input.lookupSequence || !input.isConnected
						|| doctype !== input.dataset.linkDoctype || inputValueAtRequest !== input.value.trim()
						|| document.activeElement !== input) return;
					list.innerHTML = (rows || []).map((row, index) => `
						<button id="${list.id}-option-${index}" class="portal-link-option" type="button" role="option" aria-selected="false"
							data-link-option="${index}" data-link-value="${escapeHtml(row.value)}">
							<span>${escapeHtml(row.label || row.value)}</span>
							${row.description ? `<small>${escapeHtml(row.description)}</small>` : ""}
						</button>`).join("");
					setExpanded(input, list, Boolean(rows?.length));
				} catch (error) {
					if (sequence !== input.lookupSequence || !input.isConnected
						|| doctype !== input.dataset.linkDoctype || inputValueAtRequest !== input.value.trim()) return;
					const feedback = form.querySelector(".form-feedback");
					const denied = doctype === "Item"
						? lookupErrorMessage(error, "Item Read")
						: doctype === "UOM"
							? lookupErrorMessage(error, "UOM Read")
							: errorMessage(error);
					if (feedback) feedback.textContent = `Link lookup failed. ${denied}`;
					setExpanded(input, list, false);
				}
			}, 180);
		};
		form.querySelectorAll("[data-link-suggestion-id]").forEach((input) => {
			const list = input.closest(".portal-link-control").querySelector(".portal-link-suggestions");
			input.suggestionList = list;
			const positionList = () => {
				if (list.hidden || !input.isConnected) return;
				const rect = input.getBoundingClientRect();
				list.style.left = `${Math.max(8, rect.left)}px`;
				list.style.width = `${rect.width}px`;
				list.style.top = `${rect.bottom + 4}px`;
				if (rect.bottom + Math.min(260, list.scrollHeight || 260) + 8 > window.innerHeight && rect.top > list.offsetHeight) {
					list.style.top = `${Math.max(8, rect.top - list.offsetHeight - 4)}px`;
				}
			};
			input.positionSuggestionList = positionList;
			list.addEventListener("click", (event) => {
				const option = event.target.closest("[data-link-option]");
				if (option) selectOption(input, option);
			});
			list.addEventListener("mousedown", (event) => event.preventDefault());
			input.addEventListener("focus", () => {
				input.lastSuggestionFocusAt = Date.now();
				positionList();
				loadOptions(input, "");
			});
			input.addEventListener("click", () => {
				if (list.hidden && Date.now() - (input.lastSuggestionFocusAt || 0) > 120) {
					loadOptions(input, input.value.trim());
				}
			});
			input.addEventListener("input", () => {
				if (input.skipNextLookup) {
					input.skipNextLookup = false;
					return;
				}
				positionList();
				loadOptions(input);
			});
			input.addEventListener("keydown", (event) => {
				const options = [...list.querySelectorAll("[data-link-option]")];
				const activeIndex = options.findIndex((option) => option.getAttribute("aria-selected") === "true");
				if (event.key === "Escape") {
					setExpanded(input, list, false);
				} else if (event.key === "ArrowDown" && options.length) {
					event.preventDefault();
					const nextIndex = (activeIndex + 1) % options.length;
					options.forEach((option, index) => option.setAttribute("aria-selected", String(index === nextIndex)));
					input.setAttribute("aria-activedescendant", `${list.id}-option-${nextIndex}`);
				} else if (event.key === "ArrowUp" && options.length) {
					event.preventDefault();
					const nextIndex = activeIndex <= 0 ? options.length - 1 : activeIndex - 1;
					options.forEach((option, index) => option.setAttribute("aria-selected", String(index === nextIndex)));
					input.setAttribute("aria-activedescendant", `${list.id}-option-${nextIndex}`);
				} else if (event.key === "Enter" && !list.hidden && options.length) {
					event.preventDefault();
					selectOption(input, options[activeIndex < 0 ? 0 : activeIndex]);
				}
			});
			input.addEventListener("blur", () => {
				window.setTimeout(() => setExpanded(input, list, false), 120);
			});
			window.addEventListener("resize", positionList);
			document.addEventListener("scroll", positionList, true);
		});
		form.addEventListener("change", (event) => {
			const source = event.target;
			const parentField = source.dataset.editorField || source.dataset.childField;
			if (!parentField) return;
			form.querySelectorAll("[data-link-suggestion-id]").forEach((input) => {
				const isSameRow = source.dataset.childIndex === input.dataset.childIndex
					&& Boolean(source.dataset.childField) === Boolean(input.dataset.childField);
				const isDynamicParent = isSameRow && input.dataset.linkOptionsField === parentField;
				const isQueryParent = isSameRow && input.dataset.linkQueryParent === parentField;
				const filterDependsOn = input.dataset.linkFilters.includes(`doc.${parentField}`)
					|| input.dataset.linkFilters.includes(`parent.${parentField}`);
				if (!isDynamicParent && !isQueryParent && !filterDependsOn) return;
				const list = input.suggestionList;
				clearTimeout(input.lookupTimer);
				input.lookupSequence = (input.lookupSequence || 0) + 1;
				list.replaceChildren();
				setExpanded(input, list, false);
				if (isDynamicParent) {
					const nextDoctype = source.value.trim();
					if (nextDoctype !== (input.dataset.linkDoctype || "")) {
						input.dataset.linkDoctype = nextDoctype;
						if (input.value) {
							input.value = "";
							syncEditorValue(input, doc);
						}
					}
				}
				if (isQueryParent && document.activeElement === input) {
					window.setTimeout(() => {
						if (input.isConnected && document.activeElement === input) loadOptions(input, "");
					}, 0);
				}
			});
		});
	};

	const loadItemUomChoices = async (itemCode, referenceDoctype, query = "", pageLength = 50) => {
		const rows = await call("frappe.desk.search.search_link", {
			doctype: "UOM",
			txt: query,
			query: "erpnext.controllers.queries.get_item_uom_query",
			filters: { item_code: itemCode },
			page_length: pageLength,
			reference_doctype: referenceDoctype,
		});
		return new Set((rows || []).map((row) => row.value).filter(Boolean));
	};

	const loadDocumentItemDetails = async (form, doc, row, tableName, rowIndex, childMeta, parentMeta, changedField = "item_code") => {
		if (!row?.item_code || !doc.company || !childMeta || !parentMeta
			|| !form.querySelector(`[data-child-table="${tableName}"] [data-child-field="item_code"][data-child-index="${rowIndex}"]`)) return;
		const sequence = (pricingRequestSequence.get(row) || 0) + 1;
		pricingRequestSequence.set(row, sequence);
		const contextValues = () => [doc.doctype, JSON.stringify(row),
			doc.company, doc.customer, doc.supplier, doc.party_name, doc.transaction_date, doc.posting_date,
			doc.bill_date, doc.selling_price_list, doc.buying_price_list, doc.price_list, doc.price_list_currency,
			doc.plc_conversion_rate, doc.currency, doc.conversion_rate, doc.set_warehouse, doc.tax_category,
			doc.ignore_pricing_rule, doc.material_request_type, doc.is_subcontracted, doc.order_type, doc.is_return, doc.is_pos];
		const context = JSON.stringify(contextValues());
		const rowSnapshot = { ...row };
		const current = () => pricingRequestSequence.get(row) === sequence
			&& form.isConnected && doc[tableName]?.[rowIndex] === row
			&& JSON.stringify(contextValues()) === context;
		let lookupStage = "UOM options";
		try {
			const validUoms = await loadItemUomChoices(row.item_code, doc.doctype);
			if (!current()) return;
			let uom = row.uom && validUoms.has(row.uom) ? row.uom : "";
			const readableParentValue = (fieldname) => {
				const field = (parentMeta.fields || []).find((candidate) => candidate.fieldname === fieldname);
				return field && fieldPermission(parentMeta, field, "read", doc) ? doc[fieldname] : undefined;
			};
			const readableRowValue = (fieldname) => {
				const field = (childMeta.fields || []).find((candidate) => candidate.fieldname === fieldname);
				return field && fieldPermission(parentMeta, field, "read", doc) ? row[fieldname] : undefined;
			};
			const args = {
				doctype: doc.doctype,
				parenttype: doc.doctype,
				item_code: row.item_code,
				company: readableParentValue("company"),
				customer: readableParentValue("customer")
					|| (doc.doctype === "Quotation" && readableParentValue("quotation_to") === "Customer" ? readableParentValue("party_name") : undefined)
					|| (doc.doctype === "Opportunity" && readableParentValue("opportunity_from") === "Customer" ? readableParentValue("party_name") : undefined),
				supplier: readableParentValue("supplier"),
				transaction_date: readableParentValue("transaction_date") || readableParentValue("posting_date"),
				posting_date: readableParentValue("posting_date"),
				bill_date: readableParentValue("bill_date"),
				price_list: readableParentValue("selling_price_list") || readableParentValue("buying_price_list") || readableParentValue("price_list"),
				selling_price_list: readableParentValue("selling_price_list"),
				buying_price_list: readableParentValue("buying_price_list"),
				price_list_currency: readableParentValue("price_list_currency"),
				plc_conversion_rate: readableParentValue("plc_conversion_rate") || 1,
				currency: readableParentValue("currency"),
				conversion_rate: readableParentValue("conversion_rate") || 1,
				qty: readableRowValue("qty") ?? 1,
				uom: readableRowValue("uom") ? uom : undefined,
				conversion_factor: changedField === "item_code" ? undefined : readableRowValue("conversion_factor"),
				warehouse: readableRowValue("warehouse"),
				set_warehouse: readableParentValue("set_warehouse"),
				stock_qty: readableRowValue("stock_qty"),
				net_rate: readableRowValue("net_rate") ?? readableRowValue("rate"),
				base_net_rate: readableRowValue("base_net_rate"),
				price_list_rate: readableRowValue("price_list_rate"),
				discount_percentage: readableRowValue("discount_percentage"),
				discount_amount: readableRowValue("discount_amount"),
				item_tax_template: readableRowValue("item_tax_template"),
				ignore_pricing_rule: readableParentValue("ignore_pricing_rule") || 0,
				material_request_type: readableParentValue("material_request_type"),
				is_subcontracted: readableParentValue("is_subcontracted") || 0,
				order_type: readableParentValue("order_type"),
				is_return: readableParentValue("is_return") || 0,
				is_pos: readableParentValue("is_pos") || 0,
				child_doctype: childMeta.name,
				child_docname: readableRowValue("name"),
			};
			const tableRows = (doc[tableName] || []).map((item) => {
				const readableItem = { ...item };
				for (const field of childMeta.fields || []) {
					if (!fieldPermission(parentMeta, field, "read", doc)) delete readableItem[field.fieldname];
				}
				return readableItem;
			});
			const readableDoc = { doctype: doc.doctype };
			for (const field of parentMeta.fields || []) {
				if (fieldPermission(parentMeta, field, "read", doc) && doc[field.fieldname] !== undefined) {
					readableDoc[field.fieldname] = doc[field.fieldname];
				}
			}
			lookupStage = "ERPNext item details";
			const details = await call("erpnext.stock.get_item_details.get_item_details", {
				args,
				doc: { ...readableDoc, items: tableRows },
				overwrite_warehouse: changedField === "item_code",
			});
			if (!current()) return;
			if (!uom || !validUoms.has(uom)) {
				const defaultUom = details.uom || details.stock_uom || "";
				uom = validUoms.has(defaultUom) ? defaultUom : "";
			}
			const readableChildFields = new Set((childMeta.fields || [])
				.filter((field) => fieldPermission(parentMeta, field, "read", doc))
				.map((field) => field.fieldname));
			Object.entries(details || {}).forEach(([fieldname, value]) => {
				if (readableChildFields.has(fieldname) && value !== undefined && fieldname !== "uom"
					&& row[fieldname] === rowSnapshot[fieldname]) row[fieldname] = value;
			});
			if (readableChildFields.has("uom") && row.uom === rowSnapshot.uom) row.uom = uom;
			syncDisplayedFields(form, doc, tableName, rowIndex);
		} catch (error) {
			if (current()) {
				const feedback = form.querySelector(".form-feedback");
				const denied = lookupStage === "UOM options"
					? lookupErrorMessage(error, "UOM Read")
					: lookupErrorMessage(error, "Item Read");
				if (feedback) feedback.textContent = `${lookupStage} lookup failed. Your current row values were kept. ${denied}`;
			}
		}
	};

	const loadDocumentTaxTemplate = async (form, doc, meta, docs, templateField, draftKey) => {
		const templateName = doc[templateField.fieldname];
		const taxTable = (meta.fields || []).find((field) => field.fieldtype === "Table" && field.fieldname === "taxes");
		if (!taxTable) return;
		const taxRows = docs.find((candidate) => candidate.name === taxTable.options);
		if (!taxRows) return;
		const sequence = (form.taxTemplateSequence || 0) + 1;
		form.taxTemplateSequence = sequence;
		const context = JSON.stringify([doc.doctype, doc.company, templateName]);
		try {
			const rows = templateName ? await call("erpnext.controllers.accounts_controller.get_taxes_and_charges", {
				master_doctype: templateField.options,
				master_name: templateName,
			}) : [];
			if (form.taxTemplateSequence !== sequence || !form.isConnected
				|| JSON.stringify([doc.doctype, doc.company, doc[templateField.fieldname]]) !== context) return;
			doc[taxTable.fieldname] = (rows || []).map((row) => ({ ...row, doctype: taxRows.name }));
			await renderDocumentEditor(doc.doctype, doc.name || "", doc, draftKey);
		} catch (error) {
			if (form.taxTemplateSequence !== sequence || !form.isConnected) return;
			const feedback = form.querySelector("#document-form-feedback");
			if (feedback) feedback.textContent = `Tax template lookup failed. Your current tax rows were kept. ${errorMessage(error)}`;
		}
	};

	const loadQuotationItemDetails = async (form, doc, rowIndex, partyDetails, parentRequestIsCurrent = () => true) => {
		const row = doc.items?.[rowIndex];
		const status = form.querySelector("#item-pricing-status");
		if (!row || !status) return;
		if (!doc.party_name || !doc.company || !row.item_code) {
			status.textContent = "Select a Customer, Company, and Item to load ERPNext pricing.";
			return;
		}
		const sequence = (pricingRequestSequence.get(row) || 0) + 1;
		pricingRequestSequence.set(row, sequence);
		const contextKey = JSON.stringify([
			doc.party_name,
			doc.company,
			doc.transaction_date,
			doc.selling_price_list,
			doc.currency,
			row.item_code,
			row.qty,
			row.uom,
			row.conversion_factor,
		]);
		const isCurrentRequest = (parentRequestIsCurrent = () => true) => pricingRequestSequence.get(row) === sequence
			&& parentRequestIsCurrent()
			&& form.isConnected
			&& doc.items?.[rowIndex] === row
			&& JSON.stringify([
				doc.party_name,
				doc.company,
				doc.transaction_date,
				doc.selling_price_list,
				doc.currency,
				row.item_code,
				row.qty,
				row.uom,
				row.conversion_factor,
			]) === contextKey;
		status.textContent = `Loading ERPNext price for ${row.item_code}…`;
		try {
			if (!partyDetails) throw new Error("Customer pricing context is unavailable. Change the customer or retry.");
			if (!isCurrentRequest(parentRequestIsCurrent)) return;
			const availableUoms = await loadItemUomChoices(row.item_code, doc.doctype);
			if (!isCurrentRequest(parentRequestIsCurrent)) return;
			let selectedUom = row.uom && availableUoms.has(row.uom) ? row.uom : "";
			if (row.uom && !selectedUom) {
				const matchingUoms = await loadItemUomChoices(row.item_code, doc.doctype, row.uom);
				if (!isCurrentRequest(parentRequestIsCurrent)) return;
				if (matchingUoms.has(row.uom)) selectedUom = row.uom;
			}
			["customer_group", "territory"].forEach((field) => {
				if (partyDetails[field] !== undefined) doc[field] = partyDetails[field];
			});
			const quantity = row.qty === undefined || row.qty === null || row.qty === ""
				? 1
				: Number(row.qty);
			const pricingDoc = {
				...doc,
				items: (doc.items || []).map((item) => ({ ...item })),
			};
			if (pricingDoc.items[rowIndex]) pricingDoc.items[rowIndex].uom = selectedUom;
			const priceDetails = await call("erpnext.stock.get_item_details.get_item_details", {
				doc: pricingDoc,
				args: {
					doctype: "Quotation",
					company: doc.company,
					customer: doc.quotation_to === "Customer" ? doc.party_name : undefined,
					quotation_to: doc.quotation_to || "Customer",
					item_code: row.item_code,
					qty: quantity,
					transaction_date: doc.transaction_date,
					price_list: doc.selling_price_list || partyDetails.selling_price_list,
					price_list_currency: doc.price_list_currency || partyDetails.price_list_currency,
					plc_conversion_rate: doc.plc_conversion_rate || 1,
					currency: doc.currency || partyDetails.currency,
					conversion_rate: doc.conversion_rate || 1,
					uom: selectedUom,
					conversion_factor: selectedUom ? row.conversion_factor : undefined,
					warehouse: row.warehouse,
					set_warehouse: doc.set_warehouse,
					stock_qty: row.stock_qty,
					net_rate: row.rate,
					base_net_rate: row.base_net_rate,
					item_tax_template: row.item_tax_template,
					tax_category: doc.tax_category,
					child_doctype: row.doctype || "Quotation Item",
					child_docname: row.name,
					ignore_pricing_rule: doc.ignore_pricing_rule || 0,
					order_type: doc.order_type,
					is_pos: 0,
					is_return: 0,
				},
			});
			if (!isCurrentRequest(parentRequestIsCurrent)) return;
			const itemFields = [
				"item_code", "item_name", "description", "item_group", "brand", "uom", "stock_uom",
				"conversion_factor", "stock_qty", "price_list_rate", "base_price_list_rate", "rate", "amount",
				"discount_percentage", "discount_amount", "base_rate", "base_amount", "warehouse",
				"item_tax_template", "item_tax_rate", "income_account", "cost_center", "margin_type",
				"margin_rate_or_amount", "pricing_rules", "blanket_order_rate",
			];
			itemFields.filter((field) => field !== "uom").forEach((field) => {
				if (priceDetails[field] !== undefined) row[field] = priceDetails[field];
			});
			row.uom = selectedUom || [priceDetails.uom, priceDetails.stock_uom, row.stock_uom].find((uom) => availableUoms.has(uom)) || "";
			row.qty = quantity;
			row.price_list_rate = Number(priceDetails.price_list_rate ?? row.price_list_rate ?? 0);
			[
				"customer_name", "customer_group", "territory", "contact_person", "contact_email", "contact_mobile",
				"customer_address", "address_display", "shipping_address_name", "shipping_address",
				"company_address", "company_address_display", "tax_category", "taxes_and_charges",
				"payment_terms_template", "sales_team",
			].forEach((field) => {
				if (partyDetails[field] !== undefined) doc[field] = partyDetails[field];
			});
			const setCalculatedRate = () => {
				const effectiveRate = doc.doctype === "Quotation" && row.blanket_order_rate
					? Number(row.blanket_order_rate)
					: Number(row.price_list_rate || 0);
				const margin = Number(row.margin_rate_or_amount || 0);
				const rateWithMargin = row.margin_type === "Percentage"
					? effectiveRate + effectiveRate * margin / 100
					: effectiveRate + margin;
				if (Number(row.discount_percentage) && !Number(row.discount_amount)) {
					row.discount_amount = rateWithMargin * Number(row.discount_percentage) / 100;
				}
				let rate = rateWithMargin;
				if (Number(row.discount_amount) > 0) {
					rate -= Number(row.discount_amount);
					row.discount_percentage = rateWithMargin ? 100 * Number(row.discount_amount) / rateWithMargin : 0;
				}
				row.rate_with_margin = rateWithMargin;
				row.base_rate_with_margin = rateWithMargin * Number(doc.conversion_rate || 1);
				row.rate = Math.max(0, rate);
				row.amount = row.rate * row.qty;
				row.base_rate = row.rate * Number(doc.conversion_rate || 1);
				row.base_amount = row.amount * Number(doc.conversion_rate || 1);
				row.net_rate = row.rate;
				row.net_amount = row.amount;
			};
			setCalculatedRate();
			syncDisplayedFields(form, doc, "items", rowIndex);
			syncDisplayedFields(form, doc);
			const displayRate = new Intl.NumberFormat("en-IN", {
				style: "currency",
				currency: doc.currency || "INR",
			}).format(row.rate);
			status.textContent = `ERPNext price: ${displayRate} per ${row.uom || row.stock_uom || "unit"} (price list ${doc.selling_price_list || "not set"}).`;
		} catch (error) {
			if (isCurrentRequest(parentRequestIsCurrent)) {
				status.textContent = `ERPNext pricing lookup failed. Your current item values have been kept. ${errorMessage(error)}`;
			}
		}
	};

	const refreshQuotationItems = async (form, doc, { resetPriceList = false } = {}) => {
		if (!doc.party_name || !doc.company) {
			const status = form.querySelector("#item-pricing-status");
			if (status) status.textContent = "Select a Customer and Company to load ERPNext pricing.";
			return;
		}
		const sequence = (quotationRefreshSequence.get(form) || 0) + 1;
		quotationRefreshSequence.set(form, sequence);
		const isCurrentRequest = () => quotationRefreshSequence.get(form) === sequence && form.isConnected;
		const status = form.querySelector("#item-pricing-status");
		if (status) status.textContent = "Refreshing ERPNext pricing…";
		try {
			const partyDetails = await call("erpnext.accounts.party.get_party_details", {
				party: doc.party_name,
				party_type: doc.quotation_to || "Customer",
				company: doc.company,
				posting_date: doc.transaction_date,
				price_list: resetPriceList ? undefined : doc.selling_price_list,
				currency: doc.currency,
				doctype: "Quotation",
			});
			if (!isCurrentRequest()) return;
			if (resetPriceList || !doc.selling_price_list) {
				doc.selling_price_list = partyDetails.selling_price_list || doc.selling_price_list;
				doc.price_list_currency = partyDetails.price_list_currency || doc.price_list_currency;
				doc.currency = partyDetails.currency || doc.currency;
			}
			["customer_group", "territory"].forEach((field) => {
				if (partyDetails[field] !== undefined) doc[field] = partyDetails[field];
			});
			syncDisplayedFields(form, doc);
			await Promise.all((doc.items || []).map((item, index) =>
				item.item_code ? loadQuotationItemDetails(form, doc, index, partyDetails, isCurrentRequest) : null));
		} catch (error) {
			if (isCurrentRequest() && status) status.textContent = `Pricing unavailable. ${errorMessage(error)}`;
		}
	};

	const prepareDocumentPayload = (doc, meta, docs) => {
		const payload = JSON.parse(JSON.stringify(doc));
		for (const tableField of (meta.fields || []).filter((field) => field.fieldtype === "Table")) {
			const childMeta = docs.find((candidate) => candidate.name === tableField.options);
			const itemTable = (childMeta?.fields || []).some((field) =>
				field.fieldname === "item_code" && field.fieldtype === "Link" && field.options === "Item");
			if (!itemTable || !Array.isArray(payload[tableField.fieldname])) continue;
			for (const row of payload[tableField.fieldname]) {
				for (const field of childMeta.fields || []) {
					if (Object.prototype.hasOwnProperty.call(row, field.fieldname) && !fieldPermission(meta, field, "read", doc)) {
						delete row[field.fieldname];
					}
				}
			}
		}
		const removeBlankReadOnlyFields = (record, recordMeta) => {
			for (const field of recordMeta.fields || []) {
				if (field.read_only && record[field.fieldname] === "") delete record[field.fieldname];
				if (field.fieldtype !== "Table" || !Array.isArray(record[field.fieldname])) continue;
				const childMeta = docs.find((candidate) => candidate.name === field.options);
				if (childMeta) {
					record[field.fieldname].forEach((row) => removeBlankReadOnlyFields(row, childMeta));
				}
			}
		};
		removeBlankReadOnlyFields(payload, meta);
		return payload;
	};

	const renderDocumentEditor = async (doctype, name = "", suppliedDoc = null, draftKey = "") => {
		if (!name) {
			draftKey ||= crypto.randomUUID();
			suppliedDoc ||= { doctype };
			editorDrafts.set(draftKey, suppliedDoc);
		}
		const sequence = beginView({ type: "editor", doctype, name, draftKey });
		const isNew = !name;
		const documentPermission = await hasPermission(doctype, isNew ? "create" : "write", name);
		const canOpenEditor = isNew || await canEditWorkflowDocument(doctype, name, documentPermission);
		if (!documentPermission || !canOpenEditor) {
			if (isCurrentView(sequence)) content.innerHTML = emptyState("Read-only access", `Your current ERPNext permissions do not allow ${isNew ? "creating" : "editing"} ${doctype} records.`);
			return;
		}
		if (!isCurrentView(sequence)) return;
		try {
			const { meta, docs } = await loadMetaBundle(doctype);
			if (!isCurrentView(sequence)) return;
			const doc = suppliedDoc || (isNew
				? { doctype }
				: await call("frappe.client.get", { doctype, name }));
			if (!isCurrentView(sequence)) return;
			if (isNew) {
				doc.owner ||= userName;
				const titleField = meta.title_field;
				if (titleField && (doc[titleField] === undefined || doc[titleField] === null)) doc[titleField] = "";
				for (const field of meta.fields || []) {
					if (field.fieldname === titleField) continue;
					if (doc[field.fieldname] !== undefined || field.default === undefined || field.default === null || field.default === "") continue;
					if (field.default === "__user") doc[field.fieldname] = userName;
					else if (field.default === "Today" || field.default === "__today") doc[field.fieldname] = getToday();
					else if (field.default === "Now" || field.default === "__now") doc[field.fieldname] = frappe.datetime?.now_datetime?.() || new Date().toISOString().slice(0, 16).replace("T", " ");
					else doc[field.fieldname] = field.default;
				}
				if (doctype === "Quotation") {
					doc.quotation_to ||= "Customer";
					doc.transaction_date ||= getToday();
					doc.valid_till ||= getFutureDate(30);
				}
				for (const tableField of (meta.fields || []).filter((field) => field.fieldtype === "Table")) {
					const childMeta = docs.find((candidate) => candidate.name === tableField.options);
					const hasItemCode = (childMeta?.fields || []).some((field) =>
						field.fieldname === "item_code" && field.fieldtype === "Link" && field.options === "Item");
					if (hasItemCode && doctype !== "Quotation" && !doc[tableField.fieldname]?.length) {
						doc[tableField.fieldname] = [{ doctype: tableField.options }];
					}
				}
			}
			const canWritePermission = await hasPermission(doctype, isNew ? "create" : "write", name);
			const canWrite = isNew
				? canWritePermission
				: await canEditWorkflowDocument(doctype, name, canWritePermission);
			if (!isCurrentView(sequence)) return;
			const title = isNew ? `New ${doctype}` : `${doctype}: ${name}`;
			const docstatus = Number(doc.docstatus || 0);
			const formActions = `
				<div class="form-feedback" id="document-form-feedback" role="status" aria-live="polite"></div>
				<div class="form-actions">
					<button class="button button-light" type="button" data-return-workspace="${escapeHtml(currentWorkspace)}">Cancel</button>
					<a class="button button-outline" href="${escapeHtml(deskHref(doctype, name))}" target="_blank" rel="noopener">Open in Desk</a>
					${canWrite ? `<button class="button button-primary" type="submit">${isNew ? "Create" : "Save"} ${escapeHtml(doctype)}${doctype === "Quotation" && docstatus === 0 ? " draft" : ""}</button>` : `<span class="readonly-note">Read-only</span>`}
				</div>`;
			content.innerHTML = section(
				title,
				isNew ? "ERPNext will apply its existing validations and defaults when this record is saved." : "Fields and actions are governed by the document’s current ERPNext permissions.",
				`<form id="portal-document-form" class="portal-form" data-doctype="${escapeHtml(doctype)}" data-name="${escapeHtml(name)}">
					<div class="portal-form-grid">${renderEditorBody(doc, meta, docs, canWrite)}</div>${formActions}
				</form>`,
			);
			const form = content.querySelector("#portal-document-form");
			setupLinkInputs(form, doc);
			if (doctype === "Quotation") {
				form.insertAdjacentHTML("beforeend", `<p id="item-pricing-status" class="form-feedback" role="status" aria-live="polite">ERPNext pricing is loaded after you select each Customer, Company, and Item.</p>`);
			}
			form.addEventListener("input", (event) => {
				if (event.target.matches("[data-editor-field], [data-child-field]")) syncEditorValue(event.target, doc);
			});
			form.addEventListener("change", (event) => {
				if (event.target.matches("[data-editor-field], [data-child-field]")) syncEditorValue(event.target, doc);
				const changedField = event.target.dataset.editorField;
				if (changedField) {
					const templateField = (meta.fields || []).find((field) => field.fieldname === changedField
						&& field.fieldname === "taxes_and_charges" && field.fieldtype === "Link"
						&& ["Sales Taxes and Charges Template", "Purchase Taxes and Charges Template"].includes(field.options));
					if (templateField) loadDocumentTaxTemplate(form, doc, meta, docs, templateField, draftKey);
				}
				const pricingContextFields = ["company", "customer", "supplier", "party_name", "transaction_date", "posting_date", "bill_date", "selling_price_list", "buying_price_list", "price_list", "price_list_currency", "plc_conversion_rate", "currency", "conversion_rate", "set_warehouse", "tax_category", "ignore_pricing_rule", "material_request_type", "is_subcontracted"];
				const changedContextField = event.target.dataset.editorField;
				if (changedContextField && pricingContextFields.includes(changedContextField)) {
					(meta.fields || []).filter((field) => field.fieldtype === "Table").forEach((tableField) => {
						const childMeta = docs.find((candidate) => candidate.name === tableField.options);
						const hasItemCode = (childMeta?.fields || []).some((field) => field.fieldname === "item_code" && field.fieldtype === "Link" && field.options === "Item");
						if (!hasItemCode || (doctype === "Quotation" && tableField.fieldname === "items")) return;
						(doc[tableField.fieldname] || []).forEach((row, index) => loadDocumentItemDetails(form, doc, row, tableField.fieldname, index, childMeta, meta, changedContextField));
					});
				}
				if (event.target.dataset.childField) {
					const tableName = event.target.closest(".portal-child-table")?.dataset.childTable;
					const tableField = (meta.fields || []).find((field) => field.fieldtype === "Table" && field.fieldname === tableName);
					const childMeta = docs.find((candidate) => candidate.name === tableField?.options);
					const hasItemCode = (childMeta?.fields || []).some((field) => field.fieldname === "item_code" && field.fieldtype === "Link" && field.options === "Item");
					const itemContextFields = ["item_code", "qty", "uom", "conversion_factor", "warehouse", "rate", "discount_percentage", "discount_amount", "price_list_rate"];
					if (hasItemCode && itemContextFields.includes(event.target.dataset.childField)
						&& !(doctype === "Quotation" && tableName === "items")) {
						const rowIndex = Number(event.target.dataset.childIndex);
						const row = doc[tableName]?.[rowIndex];
						if (row) loadDocumentItemDetails(form, doc, row, tableName, rowIndex, childMeta, meta, event.target.dataset.childField);
					}
				}
				if (doctype !== "Quotation") return;
				if (["item_code", "qty", "uom", "conversion_factor", "warehouse"].includes(event.target.dataset.childField)
					|| ["quotation_to", "party_name", "company", "transaction_date", "selling_price_list", "price_list_currency", "currency", "set_warehouse"].includes(event.target.dataset.editorField)) {
					refreshQuotationItems(form, doc, {
						resetPriceList: event.target.dataset.editorField === "party_name",
					});
				}
			});
			form.addEventListener("click", async (event) => {
				const addButton = event.target.closest("[data-add-child]");
				const removeButton = event.target.closest("[data-remove-child]");
				if (!addButton && !removeButton) return;
				form.querySelectorAll("[data-editor-field], [data-child-field]").forEach((input) => syncEditorValue(input, doc));
				if (addButton) {
					const field = meta.fields.find((candidate) => candidate.fieldname === addButton.dataset.addChild);
					doc[field.fieldname] ||= [];
					doc[field.fieldname].push({ doctype: field.options });
				} else {
					const table = removeButton.closest(".portal-child-table");
					const fieldname = table?.dataset.childTable;
					const index = Number(removeButton.dataset.childIndex);
					if (fieldname && doc[fieldname]) doc[fieldname].splice(index, 1);
				}
				await renderDocumentEditor(doctype, name, doc, draftKey);
			});
			form.addEventListener("submit", async (event) => {
				event.preventDefault();
				if (!form.reportValidity()) return;
				form.querySelectorAll("[data-editor-field], [data-child-field]").forEach((input) => syncEditorValue(input, doc));
				const feedback = form.querySelector("#document-form-feedback");
				const submit = form.querySelector('[type="submit"]');
				submit.disabled = true;
				feedback.textContent = "Saving with ERPNext validation…";
				try {
					const stillPermitted = await hasPermission(doctype, isNew ? "create" : "write", name);
					if (!stillPermitted || (!isNew && !await canEditWorkflowDocument(doctype, name, stillPermitted))) {
						throw new Error(`Your current ERPNext permissions no longer allow ${isNew ? "creating" : "editing"} this record.`);
					}
					const payload = prepareDocumentPayload(doc, meta, docs);
					const saved = await call(isNew ? "frappe.client.insert" : "frappe.client.save", { doc: payload });
					if (draftKey) editorDrafts.delete(draftKey);
					if (!isCurrentView(sequence)) return;
					// Replace the completed editor so Back cannot reopen a submitted form.
					history.replaceState(null, "");
					if (doctype === "Event" && doc.reference_doctype && doc.reference_docname) {
						await renderRecordView(doc.reference_doctype, doc.reference_docname);
					} else {
						await renderRecordView(doctype, saved.name);
					}
					showAlert(`${doctype} ${saved.name} saved successfully.`);
				} catch (error) {
					feedback.textContent = errorMessage(error);
					submit.disabled = false;
				}
			});
		} catch (error) {
			if (isCurrentView(sequence)) content.innerHTML = emptyState(permissionError(error) ? "Access restricted" : "Form unavailable", errorMessage(error));
		}
	};

	const mappingActions = {
		Lead: [
			["Create Customer", "Customer", "erpnext.crm.doctype.lead.lead.make_customer"],
			["Create Opportunity", "Opportunity", "erpnext.crm.doctype.lead.lead.make_opportunity"],
			["Prepare Quotation", "Quotation", "erpnext.crm.doctype.lead.lead.make_quotation"],
		],
		Opportunity: [
			["Prepare Quotation", "Quotation", "erpnext.crm.doctype.opportunity.opportunity.make_quotation"],
			["Create Customer", "Customer", "erpnext.crm.doctype.opportunity.opportunity.make_customer"],
		],
		Quotation: [
			["Create Sales Order", "Sales Order", "erpnext.selling.doctype.quotation.quotation.make_sales_order"],
			["Create Sales Invoice", "Sales Invoice", "erpnext.selling.doctype.quotation.quotation.make_sales_invoice"],
		],
		"Sales Order": [
			["Create Delivery Note", "Delivery Note", "erpnext.selling.doctype.sales_order.sales_order.make_delivery_note"],
			["Create Sales Invoice", "Sales Invoice", "erpnext.selling.doctype.sales_order.sales_order.make_sales_invoice"],
			["Create Payment Entry", "Payment Entry", "erpnext.accounts.doctype.payment_entry.payment_entry.get_payment_entry"],
		],
		"Sales Invoice": [
			["Create Delivery Note", "Delivery Note", "erpnext.accounts.doctype.sales_invoice.sales_invoice.make_delivery_note"],
			["Create Payment Entry", "Payment Entry", "erpnext.accounts.doctype.payment_entry.payment_entry.get_payment_entry"],
		],
		"Delivery Note": [
			["Create Sales Invoice", "Sales Invoice", "erpnext.stock.doctype.delivery_note.delivery_note.make_sales_invoice"],
		],
		"Material Request": [
			["Create Request for Quotation", "Request for Quotation", "erpnext.stock.doctype.material_request.material_request.make_request_for_quotation"],
			["Create Purchase Order", "Purchase Order", "erpnext.stock.doctype.material_request.material_request.make_purchase_order"],
		],
		"Request for Quotation": [
			["Create Supplier Quotation", "Supplier Quotation", "erpnext.buying.doctype.request_for_quotation.request_for_quotation.make_supplier_quotation_from_rfq"],
		],
		"Supplier Quotation": [
			["Create Purchase Order", "Purchase Order", "erpnext.buying.doctype.supplier_quotation.supplier_quotation.make_purchase_order"],
			["Create Purchase Invoice", "Purchase Invoice", "erpnext.buying.doctype.supplier_quotation.supplier_quotation.make_purchase_invoice"],
		],
		"Purchase Order": [
			["Create Purchase Receipt", "Purchase Receipt", "erpnext.buying.doctype.purchase_order.purchase_order.make_purchase_receipt"],
			["Create Purchase Invoice", "Purchase Invoice", "erpnext.buying.doctype.purchase_order.purchase_order.make_purchase_invoice"],
			["Create Payment Entry", "Payment Entry", "erpnext.accounts.doctype.payment_entry.payment_entry.get_payment_entry"],
		],
		"Purchase Receipt": [
			["Create Purchase Invoice", "Purchase Invoice", "erpnext.stock.doctype.purchase_receipt.purchase_receipt.make_purchase_invoice"],
		],
		"Purchase Invoice": [
			["Create Payment Entry", "Payment Entry", "erpnext.accounts.doctype.payment_entry.payment_entry.get_payment_entry"],
		],
	};

	const hasRemainingRows = (doc, quantityField) => {
		const rows = Array.isArray(doc.items) ? doc.items : [];
		if (!rows.length) return false;
		return rows.some((row) => {
			const qty = Math.abs(Number(row.qty || 0));
			if (qty === 0 && doc.has_unit_price_items) return true;
			return qty > Math.abs(Number(row[quantityField] || 0));
		});
	};

	const hasRemainingAmount = (doc) => (doc.items || [])
		.some((row) => Number(row.amount || 0) > Number(row.billed_amt || 0));

	const mappingIsEligible = (doctype, target, doc) => {
		const status = String(doc.status || doc.workflow_state || "").toLowerCase();
		if (Number(doc.docstatus) === 2 || ["cancelled", "stopped", "lost", "closed"].includes(status)) return false;
		const needsSubmission = ["Quotation", "Sales Order", "Sales Invoice", "Delivery Note", "Material Request", "Request for Quotation", "Supplier Quotation", "Purchase Order", "Purchase Receipt", "Purchase Invoice"].includes(doctype);
		if (needsSubmission && Number(doc.docstatus) !== 1) return false;
		if (doctype === "Sales Order" && target === "Delivery Note") {
			return Number(doc.per_delivered) < 100 || hasRemainingRows(doc, "delivered_qty");
		}
		if (doctype === "Sales Order" && target === "Sales Invoice") {
			return Number(doc.per_billed) < 100 || hasRemainingAmount(doc);
		}
		if (doctype === "Sales Order" && target === "Payment Entry") return Number(doc.per_billed) < 100;
		if (doctype === "Sales Invoice" && target === "Payment Entry") return Number(doc.outstanding_amount) > 0;
		if (doctype === "Sales Invoice" && target === "Delivery Note") {
			return Number(doc.per_delivered) < 100 || hasRemainingRows(doc, "delivered_qty");
		}
		if (doctype === "Delivery Note" && target === "Sales Invoice") {
			return Number(doc.per_billed) < 100 || hasRemainingAmount(doc);
		}
		if (doctype === "Purchase Order" && target === "Purchase Receipt") {
			return Number(doc.per_received) < 100 || hasRemainingRows(doc, "received_qty");
		}
		if (doctype === "Purchase Order" && target === "Purchase Invoice") {
			// Match ERPNext's Purchase Order form action: invoices are available while
			// the submitted order is not fully billed. Do not infer billing state from
			// child rows when the server's authoritative percentage is missing.
			return doc.per_billed !== undefined
				&& doc.per_billed !== null
				&& doc.per_billed !== ""
				&& Number.isFinite(Number(doc.per_billed))
				&& Number(doc.per_billed) < 100;
		}
		if (doctype === "Purchase Order" && target === "Payment Entry") return Number(doc.per_billed) < 100;
		if (doctype === "Purchase Receipt" && target === "Purchase Invoice") {
			return Number(doc.per_billed) < 100 || hasRemainingAmount(doc);
		}
		if (doctype === "Purchase Invoice" && target === "Payment Entry") return Number(doc.outstanding_amount) > 0;
		if (doctype === "Quotation" && target === "Sales Order") {
			return status !== "ordered" && hasRemainingRows(doc, "ordered_qty");
		}
		if (doctype === "Material Request" && target === "Purchase Order") {
			return doc.material_request_type === "Purchase"
				&& (doc.items || []).some((row) => Number(row.ordered_qty || row.received_qty || 0) < Number(row.stock_qty || row.qty || 0));
		}
		if (doctype === "Material Request" && target === "Request for Quotation") {
			return doc.material_request_type === "Purchase" && (doc.items || []).length > 0;
		}
		if (doctype === "Supplier Quotation" && target === "Purchase Order") {
			return status !== "ordered" && (doc.items || []).length > 0;
		}
		return true;
	};

	const purchaseInvoiceMappingMessage = (doc, eligible, canCreate) => {
		if (Number(doc.docstatus) !== 1) return "Create Purchase Invoice is available only for a submitted Purchase Order.";
		const status = String(doc.status || doc.workflow_state || "").toLowerCase();
		if (["cancelled", "closed", "stopped"].includes(status) || Number(doc.docstatus) === 2) {
			return "Create Purchase Invoice is unavailable because this Purchase Order is closed or cancelled.";
		}
		if (doc.per_billed === undefined || doc.per_billed === null || doc.per_billed === "") {
			return "Create Purchase Invoice availability could not be confirmed because ERPNext did not return the billed percentage.";
		}
		if (!eligible) return "Create Purchase Invoice is unavailable because this Purchase Order is fully billed.";
		if (!canCreate) return "Create Purchase Invoice is unavailable because your account does not have permission to create Purchase Invoices.";
		return "";
	};

	const renderRecordView = async (doctype, name) => {
		const activeRoute = history.state?.smartbuy?.route;
		const returnRoute = activeRoute?.type === "record" ? activeRoute.returnRoute : activeRoute;
		const sequence = beginView({
			type: "record",
			doctype,
			name,
			returnRoute,
			refresh: () => renderRecordView(doctype, name),
		});
		content.innerHTML = `<div class="empty-state"><strong>Loading record</strong>Checking read permissions and current document state…</div>`;
		try {
			if (!await hasPermission(doctype, "read", name)) {
				if (isCurrentView(sequence)) content.innerHTML = emptyState("Access restricted", "Frappe does not grant read access to this record.");
				return;
			}
			if (!isCurrentView(sequence)) return;
			const [doc, { meta, docs }] = await Promise.all([
				call("frappe.client.get", { doctype, name }),
				loadMetaBundle(doctype),
			]);
			if (!isCurrentView(sequence)) return;
			const canWritePermission = await hasPermission(doctype, "write", name);
			const canWrite = await canEditWorkflowDocument(doctype, name, canWritePermission);
			if (!isCurrentView(sequence)) return;
			const primaryContact = await loadPrimaryContactDetails(doc, meta);
			if (!isCurrentView(sequence)) return;
			let transitions = [];
			let workflowMessage = "";
			let workflowConfigured = false;
			const workflowManaged = ["Quotation", "Purchase Order"].includes(doctype);
			if (workflowManaged) {
				try {
					transitions = await call("frappe.model.workflow.get_transitions", { doc: { doctype, name } }) || [];
					workflowConfigured = true;
				} catch (error) {
					workflowMessage = permissionError(error) ? "Workflow actions are not permitted for this user." : errorMessage(error);
				}
			}
			if (!isCurrentView(sequence)) return;
			const mappingButtons = [];
			let purchaseInvoiceAvailabilityMessage = "";
			const hasSupplierChoices = Array.isArray(doc.suppliers) && doc.suppliers.length > 0;
			const supplierSelect = doctype === "Request for Quotation" && hasSupplierChoices
				? `<label class="mapping-supplier-field">Supplier<select data-map-supplier required>
					<option value="">Choose supplier</option>${doc.suppliers.map((row) =>
						`<option value="${escapeHtml(row.supplier)}">${escapeHtml(row.supplier_name || row.supplier)}</option>`).join("")}
				</select></label>`
				: "";
			for (const [label, target, method] of mappingActions[doctype] || []) {
				if (!mappingIsEligible(doctype, target, doc)) continue;
				if (doctype === "Request for Quotation" && target === "Supplier Quotation" && !hasSupplierChoices) continue;
				const canCreate = await hasPermission(target, "create");
				if (!canCreate && doctype === "Purchase Order" && target === "Purchase Invoice") {
					purchaseInvoiceAvailabilityMessage = purchaseInvoiceMappingMessage(doc, true, false);
				}
				if (canCreate) {
					if (!isCurrentView(sequence)) return;
					mappingButtons.push(`<button class="button button-light" type="button" data-map-method="${escapeHtml(method)}"
						data-map-source-doctype="${escapeHtml(doctype)}" data-map-source-name="${escapeHtml(name)}"
						data-map-target="${escapeHtml(target)}"
						${doctype === "Request for Quotation" && target === "Supplier Quotation" ? 'data-map-requires-supplier="1"' : ""}>${escapeHtml(label)}</button>`);
				}
			}
			if (doctype === "Purchase Order" && !purchaseInvoiceAvailabilityMessage) {
				const invoiceAction = mappingActions[doctype].find(([, target]) => target === "Purchase Invoice");
				if (invoiceAction && !mappingIsEligible(doctype, "Purchase Invoice", doc)) {
					purchaseInvoiceAvailabilityMessage = purchaseInvoiceMappingMessage(doc, false, false);
				}
			}
			const meetingSupported = ["Customer", "Lead", "Opportunity"].includes(doctype);
			const eventPermission = meetingSupported && await hasPermission("Event", "create");
			if (!isCurrentView(sequence)) return;
			const canAddComment = doctype === "Opportunity" && canWrite;
			const canSubmit = Boolean(meta.is_submittable)
				&& Number(doc.docstatus) === 0
				&& !(workflowManaged && (workflowConfigured || workflowMessage))
				&& await hasPermission(doctype, "submit", name);
			if (!isCurrentView(sequence)) return;
			const reviewField = doctype === "Supplier Quotation"
				? meta.fields?.find((field) => field.fieldname === "custom_review_completed")
				: null;
			const canUpdateReview = Number(doc.docstatus) === 1
				&& Boolean(reviewField?.allow_on_submit)
				&& canWrite
				&& fieldPermission(meta, reviewField, "write", doc);
			const reviewFormHtml = canUpdateReview
				? `<form class="portal-form supplier-review-form" data-supplier-review-form>
					<label class="portal-field supplier-review-checkbox">
						<span>Review Completed</span>
						<input type="checkbox" name="custom_review_completed" ${doc.custom_review_completed ? "checked" : ""}>
					</label>
					<div class="form-feedback" data-supplier-review-feedback role="status" aria-live="polite"></div>
					<div class="form-actions"><button class="button button-primary" type="submit">Save review status</button></div>
				</form>`
				: "";
			const actionButtons = [
				canSubmit ? `<button class="button button-primary" type="button" data-submit-doctype="${escapeHtml(doctype)}" data-submit-name="${escapeHtml(name)}">Submit</button>` : "",
				canWrite ? `<button class="button button-primary" type="button" data-edit-doctype="${escapeHtml(doctype)}" data-edit-name="${escapeHtml(name)}">Edit</button>` : "",
				canAddComment ? `<button class="button button-light" type="button" data-add-comment-doctype="${escapeHtml(doctype)}" data-add-comment-name="${escapeHtml(name)}">Add CRM Note</button>` : "",
				eventPermission ? `<button class="button button-light" type="button" data-add-event-doctype="${escapeHtml(doctype)}" data-add-event-name="${escapeHtml(name)}">Schedule Meeting</button>` : "",
				supplierSelect,
				...mappingButtons,
				`<a class="button button-outline" href="${escapeHtml(deskHref(doctype, name))}" target="_blank" rel="noopener">Open in Desk</a>`,
			].filter(Boolean).join("");
			const workflowHtml = transitions.length
				? `<section class="portal-section"><h3>Available workflow actions</h3><div class="portal-action-toolbar">${transitions.map((transition) =>
					`<button class="button button-light" type="button" data-workflow-action="${escapeHtml(transition.action)}"
						data-workflow-doctype="${escapeHtml(doctype)}" data-workflow-name="${escapeHtml(name)}">${escapeHtml(transition.action)}</button>`).join("")}</div></section>`
				: workflowMessage
					? `<p class="form-feedback" role="status">${escapeHtml(workflowMessage)}</p>`
					: "";
			content.innerHTML = section(
				`${doctype}: ${name}`,
				`Current status: ${recordStatus(doc, meta)}. Server permissions govern every action.`,
				`<div class="portal-action-toolbar">
					<button class="button button-light" type="button" data-record-back data-return-workspace="${escapeHtml(currentWorkspace)}">Back</button>${actionButtons}</div>
					${purchaseInvoiceAvailabilityMessage ? `<p class="form-feedback" role="status">${escapeHtml(purchaseInvoiceAvailabilityMessage)}</p>` : ""}
					${workflowHtml}
					${reviewFormHtml}
					${renderRecordDetails(doc, meta, docs)}
					${renderPrimaryContactDetails(doc, primaryContact)}
					${renderOpportunityNotes(doc, meta, docs)}`,
			);
			const reviewForm = content.querySelector("[data-supplier-review-form]");
			reviewForm?.addEventListener("submit", async (event) => {
				event.preventDefault();
				const form = event.currentTarget;
				const submit = form.querySelector('[type="submit"]');
				const feedback = form.querySelector("[data-supplier-review-feedback]");
				submit.disabled = true;
				feedback.textContent = "Saving…";
				try {
					if (!await hasPermission(doctype, "write", name)
						|| Number(doc.docstatus) !== 1
						|| !reviewField.allow_on_submit
						|| !fieldPermission(meta, reviewField, "write", doc)) {
						throw permissionDenied();
					}
					await call("frappe.client.set_value", {
						doctype,
						name,
						fieldname: JSON.stringify({ custom_review_completed: form.elements.custom_review_completed.checked ? 1 : 0 }),
					});
					await renderRecordView(doctype, name);
					showAlert("Supplier Quotation review status saved.");
				} catch (error) {
					feedback.textContent = errorMessage(error);
					submit.disabled = false;
				}
			});
			lastDataRefresh = Date.now();
		} catch (error) {
			if (isCurrentView(sequence)) content.innerHTML = emptyState(permissionError(error) ? "Access restricted" : "Record unavailable", errorMessage(error));
		}
	};

	const readableField = (doc, meta, fieldname) => {
		const field = meta.fields?.find((candidate) => candidate.fieldname === fieldname);
		return field && !field.hidden && fieldPermission(meta, field, "read", doc) ? field : null;
	};

	const loadPrimaryContactDetails = async (doc, meta) => {
		const configuration = {
			Customer: { reference: "customer_primary_contact", email: "email_id", phone: ["mobile_no", "phone"] },
			Opportunity: { reference: "contact_person", email: "contact_email", phone: ["contact_mobile", "phone"] },
		}[doc.doctype];
		if (!configuration) return null;
		const referenceField = readableField(doc, meta, configuration.reference);
		const contactName = referenceField ? doc[configuration.reference] : "";
		const parentEmailField = readableField(doc, meta, configuration.email);
		const parentPhoneField = configuration.phone.find((fieldname) => readableField(doc, meta, fieldname));
		let contact = null;
		let contactMeta = null;
		if (contactName) {
			try {
				if (await hasPermission("Contact", "read", contactName)) {
					const [contactDoc, bundle] = await Promise.all([
						call("frappe.client.get", { doctype: "Contact", name: contactName }),
						loadMetaBundle("Contact"),
					]);
					contact = contactDoc;
					contactMeta = bundle.meta;
				}
			} catch (error) {
				if (!permissionError(error)) showAlert(`Primary contact details unavailable. ${errorMessage(error)}`);
			}
		}
		const firstName = contact && readableField(contact, contactMeta, "first_name") ? contact.first_name : "";
		const lastName = contact && readableField(contact, contactMeta, "last_name") ? contact.last_name : "";
		const contactDisplayName = [firstName, lastName].filter(Boolean).join(" ");
		const contactEmail = contact && readableField(contact, contactMeta, "email_id") ? contact.email_id : "";
		const contactPhone = contact
			? ["mobile_no", "phone"].map((fieldname) =>
				readableField(contact, contactMeta, fieldname) ? contact[fieldname] : "").find(Boolean)
			: "";
		const parentPhone = parentPhoneField ? doc[parentPhoneField] : "";
		return {
			referenceLabel: referenceField?.label || (doc.doctype === "Customer" ? "Primary Contact" : "Contact Person"),
			referenceValue: contactDisplayName || contactName || (referenceField ? "No primary contact linked" : ""),
			referenceReadable: Boolean(referenceField),
			email: contactEmail || (parentEmailField ? doc[configuration.email] : ""),
			emailReadable: Boolean(contactEmail || parentEmailField),
			phone: contactPhone || parentPhone || "",
			phoneReadable: Boolean(contactPhone || parentPhoneField),
		};
	};

	const renderPrimaryContactDetails = (doc, contact) => {
		if (!contact || !["Customer", "Opportunity"].includes(doc.doctype)) return "";
		const fields = [
			contact.referenceReadable
				? `<div class="record-detail-item"><dt>${escapeHtml(contact.referenceLabel)}</dt><dd>${escapeHtml(contact.referenceValue)}</dd></div>`
				: "",
			contact.emailReadable
				? `<div class="record-detail-item"><dt>Email</dt><dd>${escapeHtml(contact.email || "—")}</dd></div>`
				: "",
			contact.phoneReadable
				? `<div class="record-detail-item"><dt>Phone</dt><dd>${escapeHtml(contact.phone || "—")}</dd></div>`
				: "",
		].filter(Boolean);
		if (!fields.length) return "";
		return `<section class="portal-section record-detail-section"><h3>Primary contact details</h3>
			<dl class="record-detail-grid">${fields.join("")}</dl></section>`;
	};

	const recordStatus = (doc, meta) => {
		for (const fieldname of ["workflow_state", "status"]) {
			if (readableField(doc, meta, fieldname) && doc[fieldname]) return doc[fieldname];
		}
		return Number(doc.docstatus) === 1 ? "Submitted" : Number(doc.docstatus) === 2 ? "Cancelled" : "Draft";
	};

	const renderDetailField = (doc, meta, fieldname) => {
		const field = readableField(doc, meta, fieldname);
		if (!field) return "";
		const value = doc[fieldname];
		let displayValue = "—";
		if (value !== null && value !== undefined && value !== "") {
			if (field.fieldtype === "Check") {
				displayValue = value === true || value === 1 || ["1", "true", "yes"].includes(String(value).toLowerCase())
					? "Yes"
					: "No";
			} else if (field.fieldtype === "Currency" && Number.isFinite(Number(value))) {
				displayValue = new Intl.NumberFormat("en-IN", {
					style: "currency",
					currency: doc.currency || "INR",
				}).format(Number(value));
			} else {
				displayValue = formatValue(fieldname, value);
			}
		}
		return `<div class="record-detail-item"><dt>${escapeHtml(field.label || formatLabel(fieldname))}</dt>
			<dd>${escapeHtml(displayValue)}</dd></div>`;
	};

	const renderDetailSection = (title, doc, meta, fieldnames) => {
		const fields = fieldnames.map((fieldname) => renderDetailField(doc, meta, fieldname)).filter(Boolean);
		if (!fields.length) return "";
		return `<section class="portal-section record-detail-section"><h3>${escapeHtml(title)}</h3>
			<dl class="record-detail-grid">${fields.join("")}</dl></section>`;
	};

	const firstReadableField = (doc, meta, fieldnames) =>
		fieldnames.find((fieldname) => readableField(doc, meta, fieldname));

	const renderChildDetails = (doc, meta, bundle, fieldname, title, preferredFields = null) => {
		const tableField = readableField(doc, meta, fieldname);
		if (!tableField || tableField.fieldtype !== "Table") return "";
		const childMeta = bundle.find((candidate) => candidate.name === tableField.options);
		if (!childMeta) return "";
		const readableFields = (childMeta.fields || []).filter((field) =>
			!field.hidden
			&& field.fieldtype !== "Section Break"
			&& field.fieldtype !== "Column Break"
			&& field.fieldtype !== "Tab Break"
			&& fieldPermission(meta, field, "read", doc)
			&& !["Table", "Button", "HTML", "Attach", "Attach Image", "Signature", "Password"].includes(field.fieldtype));
		const fields = preferredFields
			? preferredFields.map((fieldname) => readableFields.find((field) => field.fieldname === fieldname)).filter(Boolean)
			: readableFields;
		if (!fields.length) return "";
		const rows = Array.isArray(doc[fieldname]) ? doc[fieldname] : [];
		const rowHtml = rows.map((row, index) => `<article class="record-detail-child">
			<h4>${escapeHtml(title)} ${index + 1}</h4>
			<dl class="record-detail-grid">${fields.map((field) => {
				const value = row[field.fieldname];
				let displayValue = "—";
				if (value !== null && value !== undefined && value !== "") {
					if (field.fieldtype === "Check") {
						displayValue = value === true || value === 1 || ["1", "true", "yes"].includes(String(value).toLowerCase())
							? "Yes"
							: "No";
					} else if (field.fieldtype === "Currency" && Number.isFinite(Number(value))) {
						displayValue = new Intl.NumberFormat("en-IN", {
							style: "currency",
							currency: row.currency || doc.currency || "INR",
						}).format(Number(value));
					} else displayValue = formatValue(field.fieldname, value);
				}
				return `<div class="record-detail-item"><dt>${escapeHtml(field.label || formatLabel(field.fieldname))}</dt>
					<dd>${escapeHtml(displayValue)}</dd></div>`;
			}).join("")}</dl></article>`).join("");
		return `<section class="portal-section record-detail-section"><h3>${escapeHtml(title)}</h3>
			${rowHtml || `<p class="empty-state">No ${escapeHtml(title.toLowerCase())} are listed on this document.</p>`}
		</section>`;
	};

	const renderRecordDetails = (doc, meta, bundle) => {
		if (doc.doctype === "Opportunity") {
			return renderDetailSection("Opportunity details", doc, meta, [
				"party_name", "opportunity_owner", "status", "custom_next_followup_date",
			]);
		}
		if (doc.doctype === "Sales Invoice") {
			return [
				renderDetailSection("Invoice details", doc, meta, [
					firstReadableField(doc, meta, ["customer_name", "customer"]),
					"posting_date", "due_date", "status",
				].filter(Boolean)),
				renderChildDetails(doc, meta, bundle, "items", "Items", [
					"item_code", "item_name", "description", "qty", "uom", "rate", "amount",
				]),
				renderDetailSection("Totals", doc, meta, ["total", "net_total", "total_taxes_and_charges", "grand_total", "outstanding_amount"]),
			].join("");
		}
		if (doc.doctype === "Purchase Order") {
			return [
				renderDetailSection("Purchase order details", doc, meta, [
					firstReadableField(doc, meta, ["supplier_name", "supplier"]),
					"workflow_state", "status", "transaction_date", "schedule_date", "required_by", "due_date",
				].filter(Boolean)),
				renderChildDetails(doc, meta, bundle, "items", "Items", [
					"item_code", "item_name", "description", "qty", "uom", "schedule_date", "rate", "amount",
				]),
				renderDetailSection("Totals", doc, meta, ["total", "net_total", "total_taxes_and_charges", "grand_total"]),
			].join("");
		}
		if (doc.doctype === "Customer") {
			const contactFields = new Set(["customer_primary_contact", "email_id", "mobile_no"]);
			const detailFields = (meta.fields || [])
				.filter((field) => field.fieldtype !== "Table" && !contactFields.has(field.fieldname))
				.map((field) => field.fieldname);
			return renderDetailSection("Customer details", doc, meta, detailFields);
		}
		const detailFields = (meta.fields || [])
			.filter((field) => field.fieldtype !== "Table" && !["Button", "HTML", "Attach", "Attach Image", "Signature", "Password"].includes(field.fieldtype))
			.map((field) => field.fieldname);
		const details = renderDetailSection("Document details", doc, meta, detailFields);
		const tables = (meta.fields || [])
			.filter((field) => field.fieldtype === "Table")
			.map((field) => renderChildDetails(doc, meta, bundle, field.fieldname, field.label || field.options))
			.join("");
		return `${details}${tables}`;
	};

	const noteText = (value) => {
		const parsed = new DOMParser().parseFromString(String(value || ""), "text/html");
		parsed.body.querySelectorAll("script, style, iframe, object").forEach((node) => node.remove());
		parsed.body.querySelectorAll("br").forEach((node) => node.replaceWith("\n"));
		parsed.body.querySelectorAll("p, div, li").forEach((node) => node.append("\n"));
		return escapeHtml((parsed.body.textContent || "").replace(/\n{3,}/g, "\n\n").trim());
	};

	const renderOpportunityNotes = (doc, meta, bundle) => {
		// Opportunity.notes is hidden in ERPNext metadata, so the generic field renderer omits it.
		// Render only the field returned by the permission-checked document API; do not read timeline comments.
		const notesField = meta.fields?.find((field) => field.fieldname === "notes");
		const noteMeta = notesField && bundle.find((candidate) => candidate.name === notesField.options);
		const readableNoteField = noteMeta?.fields?.find((field) =>
			field.fieldname === "note" && fieldPermission(meta, field, "read", doc));
		const readableDateField = noteMeta?.fields?.find((field) =>
			field.fieldname === "added_on" && fieldPermission(meta, field, "read", doc));
		const readableAuthorField = noteMeta?.fields?.find((field) =>
			field.fieldname === "added_by" && fieldPermission(meta, field, "read", doc));
		if (doc.doctype !== "Opportunity"
			|| !Array.isArray(doc.notes)
			|| !notesField
			|| !fieldPermission(meta, notesField, "read", doc)
			|| !readableNoteField) return "";
		const notes = doc.notes.map((note, index) => ({ ...note, _portalIndex: index }))
			.sort((a, b) => readableDateField
				? String(b.added_on || "").localeCompare(String(a.added_on || "")) || a._portalIndex - b._portalIndex
				: a._portalIndex - b._portalIndex);
		const noteRows = notes.map((note) => `
			<article class="portal-crm-note">
				<div class="portal-crm-note-meta">
					${readableDateField && note.added_on ? `<time>${escapeHtml(note.added_on)}</time>` : ""}
					${readableAuthorField && note.added_by ? `<span>${escapeHtml(note.added_by)}</span>` : ""}
				</div>
				<div class="portal-crm-note-content">${noteText(note.note)}</div>
			</article>`).join("");
		return `<section class="portal-section portal-crm-notes" aria-label="CRM Notes">
			<h3>CRM Notes</h3>
			${noteRows || `<p class="empty-state">No CRM Notes were returned for this Opportunity.</p>`}
		</section>`;
	};

	const renderDocTypeView = async (doctype) => {
		const sequence = beginView({ type: "doctype", doctype, refresh: () => renderDocTypeView(doctype) });
		try {
			if (!await hasPermission("DocType", "read", doctype)) {
				if (isCurrentView(sequence)) content.innerHTML = emptyState("Access restricted", "Frappe does not grant access to this DocType configuration.");
				return;
			}
			if (!isCurrentView(sequence)) return;
			const { meta } = await loadMetaBundle(doctype);
			if (!isCurrentView(sequence)) return;
			const fields = (meta.fields || []).filter((field) => !field.hidden).map((field) => `
				<tr><td>${escapeHtml(field.label || field.fieldname)}</td><td>${escapeHtml(field.fieldtype)}</td><td>${escapeHtml(field.fieldname)}</td></tr>`).join("");
			content.innerHTML = section(
				`${doctype} · configuration`,
				"Read-only DocType metadata returned by the existing Frappe interface.",
				`<div class="data-table-wrap"><table class="data-table"><thead><tr><th>Field</th><th>Type</th><th>Fieldname</th></tr></thead><tbody>${fields}</tbody></table></div>
					<button class="button button-light" type="button" data-return-workspace="admin">Back to Administration</button>`,
			);
			lastDataRefresh = Date.now();
		} catch (error) {
			if (isCurrentView(sequence)) content.innerHTML = emptyState(permissionError(error) ? "Access restricted" : "Settings unavailable", errorMessage(error));
		}
	};

	const reportFilterDefault = (filter) => {
		const value = filter.default ?? "";
		if (filter.fieldtype === "MultiSelectList") {
			if (Array.isArray(value)) return value;
			return value ? [value] : [];
		}
		if (filter.fieldtype === "Check") return value === true || value === 1 || ["1", "true", "yes"].includes(String(value).toLowerCase()) ? 1 : 0;
		return value;
	};

	const renderReportFilter = (filter, value, linkAvailable) => {
		const fieldname = escapeHtml(filter.fieldname);
		const label = escapeHtml(filter.label || formatLabel(filter.fieldname));
		const required = filter.reqd ? "required" : "";
		if (["Link", "MultiSelectList"].includes(filter.fieldtype)) {
			if (!linkAvailable) return "";
			const suggestionId = `report-link-options-${fieldname}`;
			const valueAttr = filter.fieldtype === "Link" ? ` value="${escapeHtml(value)}"` : "";
			const multi = filter.fieldtype === "MultiSelectList";
			return `<label class="portal-field"><span>${label}${filter.reqd ? " *" : ""}</span>
				${multi ? `<div class="portal-report-multiselect"><div class="portal-report-selected" data-report-selected="${fieldname}"></div>` : ""}
				<span class="portal-link-control">
					<input type="text" data-report-filter="${fieldname}" data-report-link-filter="1" data-report-multiselect="${multi ? "1" : "0"}"
						data-link-options="${escapeHtml(filter.options || "")}" data-link-suggestion-id="${suggestionId}"
						${valueAttr} ${required} role="combobox" aria-autocomplete="list" aria-haspopup="listbox"
						aria-expanded="false" aria-controls="${suggestionId}" autocomplete="off">
					<div id="${suggestionId}" class="portal-link-suggestions" role="listbox" hidden></div>
				</span>${multi ? "</div>" : ""}</label>`;
		}
		if (filter.fieldtype === "Select") {
			const options = Array.isArray(filter.options)
				? filter.options.map((option) => typeof option === "object"
					? { label: option.label ?? option.value ?? "", value: option.value ?? option.label ?? "" }
					: { label: option, value: option })
				: String(filter.options || "").split("\n").filter(Boolean).map((option) => ({ label: option, value: option }));
			const blankOption = options.some((option) => String(option.value) === "") ? "" : `<option value="">Choose…</option>`;
			return `<label class="portal-field"><span>${label}${filter.reqd ? " *" : ""}</span><select data-report-filter="${fieldname}" ${required}>
				${blankOption}${options.map((option) => `<option value="${escapeHtml(option.value)}" ${String(value) === String(option.value) ? "selected" : ""}>${escapeHtml(option.label)}</option>`).join("")}</select></label>`;
		}
		if (filter.fieldtype === "Check") {
			return `<label class="portal-field supplier-review-checkbox"><span>${label}</span><input type="checkbox" data-report-filter="${fieldname}" ${value ? "checked" : ""}></label>`;
		}
		const inputType = filter.fieldtype === "Date" ? "date"
			: filter.fieldtype === "Datetime" ? "datetime-local"
			: ["Int", "Float", "Currency", "Percent"].includes(filter.fieldtype) ? "number" : "text";
		const step = ["Int", "Float", "Currency", "Percent"].includes(filter.fieldtype) ? 'step="any"' : "";
		return `<label class="portal-field"><span>${label}${filter.reqd ? " *" : ""}</span><input data-report-filter="${fieldname}" type="${inputType}"
			value="${escapeHtml(value)}" ${step} ${required}></label>`;
	};

	const renderReportView = async (reportName, savedFilters = {}) => {
		const viewToken = beginView({ type: "report", reportName, filters: savedFilters });
		content.innerHTML = `<div class="empty-state"><strong>Loading report</strong>Checking report access and saved filters…</div>`;
		try {
			const scriptSettings = await call("frappe.desk.query_report.get_script", { report_name: reportName });
			if (!isCurrentView(viewToken)) return;
			const reportDoc = await call("frappe.client.get", { doctype: "Report", name: reportName });
			if (!isCurrentView(viewToken)) return;
			frappe.query_reports ||= {};
			const isStandardSupplierComparison = reportName === "Supplier Quotation Comparison" && reportDoc.is_standard === "Yes";
			if (!frappe.query_reports[reportName] && isStandardSupplierComparison
				&& reportDoc.report_type === "Script Report" && scriptSettings?.script) {
				if (!frappe.dom?.eval) throw new Error("Frappe could not load this report’s filter definitions.");
				frappe.dom.eval(scriptSettings.script);
			}
			const scriptFilters = frappe.query_reports?.[reportName]?.filters;
			const filters = analyticsReportFilters[reportName]
				|| (Array.isArray(scriptFilters) && scriptFilters.length ? scriptFilters : null)
				|| (Array.isArray(scriptSettings?.filters) && scriptSettings.filters.length ? scriptSettings.filters : null)
				|| reportDoc.filters || [];
			if (isStandardSupplierComparison && !filters.length) {
				throw new Error("The installed Supplier Quotation Comparison filter definitions could not be loaded.");
			}
			const linkAvailability = new Map();
			for (const filter of filters.filter((candidate) => ["Link", "MultiSelectList"].includes(candidate.fieldtype))) {
				let available = false;
				try {
					available = await hasPermission(filter.options, "read");
				} catch (error) {
					if (!permissionError(error)) throw error;
				}
			if (!available) {
					try {
						available = await hasPermission(filter.options, "select");
					} catch (error) {
						if (!permissionError(error)) throw error;
					}
				}
				linkAvailability.set(filter.fieldname, available);
			}
			const unavailableRequiredFilters = filters.filter((filter) => filter.reqd
				&& ["Link", "MultiSelectList"].includes(filter.fieldtype)
				&& !linkAvailability.get(filter.fieldname));
			const unavailableOptionalFilters = filters.filter((filter) => !filter.reqd
				&& ["Link", "MultiSelectList"].includes(filter.fieldtype)
				&& !linkAvailability.get(filter.fieldname));
			const filterValues = Object.fromEntries(filters.map((filter) => {
				const hasSavedValue = Object.prototype.hasOwnProperty.call(savedFilters, filter.fieldname);
				const value = hasSavedValue ? savedFilters[filter.fieldname] : reportFilterDefault(filter);
				return [filter.fieldname, filter.fieldtype === "MultiSelectList"
					? Array.isArray(value) ? value : value ? [value] : []
					: filter.fieldtype === "Check" ? (value ? 1 : 0) : value ?? ""];
			}));
			const filterHtml = filters.map((filter) => renderReportFilter(
				filter,
				filterValues[filter.fieldname],
				!(["Link", "MultiSelectList"].includes(filter.fieldtype)) || linkAvailability.get(filter.fieldname),
			)).join("");
			const filterAvailabilityMessage = [
				...unavailableRequiredFilters.map((filter) => `Required filter “${filter.label || formatLabel(filter.fieldname)}” is unavailable. Existing ${filter.options} Read or Select permission is required.`),
				...unavailableOptionalFilters.map((filter) => `Optional filter “${filter.label || formatLabel(filter.fieldname)}” is unavailable under your current ${filter.options} permissions.`),
			].join(" ");
			const viewDescription = analyticsReportFilters[reportName]
				? "Edit filters for this view. Changes are temporary and do not alter the shared report definition."
				: "Run this saved report through Frappe’s permission-aware report API.";
			content.innerHTML = section(
				reportName,
				viewDescription,
				`<form id="portal-report-form" class="portal-form"><div class="portal-form-grid">${filterHtml}</div>
					<div class="form-actions"><button class="button button-primary" type="submit">Apply filters</button>
					<button class="button button-light" type="button" data-reset-report-filters>Reset filters</button>
					<button class="button button-light" type="button" data-return-workspace="${escapeHtml(currentWorkspace)}">Back</button></div>
					<p class="form-feedback" role="status" aria-live="polite">${escapeHtml(filterAvailabilityMessage)}</p>
					<div id="portal-report-results" aria-live="polite"></div></form>`,
			);
			const form = content.querySelector("#portal-report-form");
			const target = form.querySelector("#portal-report-results");
			let requestSequence = 0;
			let filterChangeTimer = 0;
			const multiFilterValues = new Map(filters.filter((filter) => filter.fieldtype === "MultiSelectList")
				.map((filter) => [filter.fieldname, [...filterValues[filter.fieldname]]]));
			const multiFilterLabels = new Map(filters.filter((filter) => filter.fieldtype === "MultiSelectList")
				.map((filter) => [filter.fieldname, new Map()]));
			filters.filter((filter) => filter.fieldtype === "Link").forEach((filter) => {
				const input = [...content.querySelectorAll("[data-report-filter]")]
					.find((candidate) => candidate.dataset.reportFilter === filter.fieldname);
				if (input && filterValues[filter.fieldname]) input.dataset.reportLinkSelectedValue = filterValues[filter.fieldname];
			});
			const getFilterInput = (fieldname) => [...form.querySelectorAll("[data-report-filter]")]
				.find((input) => input.dataset.reportFilter === fieldname);
			const renderMultiFilterValues = (filter) => {
				const selected = form.querySelector(`[data-report-selected="${filter.fieldname}"]`);
				if (!selected) return;
				selected.replaceChildren();
				for (const value of multiFilterValues.get(filter.fieldname) || []) {
					const chip = document.createElement("span");
					chip.className = "portal-report-chip";
					const text = document.createElement("span");
					text.textContent = multiFilterLabels.get(filter.fieldname)?.get(value) || value;
					const remove = document.createElement("button");
					remove.type = "button";
					remove.dataset.removeReportFilterValue = filter.fieldname;
					remove.dataset.reportFilterValue = value;
					remove.setAttribute("aria-label", `Remove ${value}`);
					remove.textContent = "×";
					chip.append(text, remove);
					selected.appendChild(chip);
				}
			};
			filters.filter((filter) => filter.fieldtype === "MultiSelectList").forEach(renderMultiFilterValues);
			const collectFilters = () => {
				const values = {};
				filters.forEach((filter) => {
					if (filter.fieldtype === "MultiSelectList") {
						values[filter.fieldname] = [...(multiFilterValues.get(filter.fieldname) || [])];
						return;
					}
					const input = getFilterInput(filter.fieldname);
					if (!input) return;
					values[filter.fieldname] = input.type === "checkbox" ? (input.checked ? 1 : 0)
						: filter.fieldtype === "Link"
							? input.dataset.reportLinkSelectedValue === input.value.trim() ? input.value.trim() : ""
							: input.value;
				});
				return values;
			};
			const getReportLinkQuery = (filter) => {
				if (typeof filter.get_query !== "function") return {};
				const previousQueryReport = frappe.query_report;
				frappe.query_report = { get_filter_value: (fieldname) => collectFilters()[fieldname] ?? "" };
				try {
					return filter.get_query() || {};
				} finally {
					if (previousQueryReport === undefined) delete frappe.query_report;
					else frappe.query_report = previousQueryReport;
				}
			};
			const reportLinkOptions = async (filter, queryText) => {
				if (filter.fieldtype === "MultiSelectList" && typeof filter.get_data === "function") {
					const previousErpnext = window.erpnext;
					const originalUtils = previousErpnext?.utils;
					window.erpnext = Object.create(previousErpnext || null);
					window.erpnext.utils = Object.create(originalUtils || null);
					window.erpnext.utils.get_link_options = (doctype, txt, filtersForLink = {}) => call("frappe.desk.search.search_link", {
						doctype, txt, filters: filtersForLink, page_length: 10, reference_doctype: reportDoc.ref_doctype,
					});
					try {
						return await filter.get_data(queryText);
					} finally {
						if (previousErpnext === undefined) delete window.erpnext;
						else window.erpnext = previousErpnext;
					}
				}
				const query = getReportLinkQuery(filter);
				return call("frappe.desk.search.search_link", {
					doctype: filter.options,
					txt: queryText,
					page_length: 10,
					query: query.query,
					filters: query.filters || {},
					reference_doctype: reportDoc.ref_doctype,
				});
			};
			const setupReportLinkInputs = () => {
				for (const filter of filters.filter((candidate) => ["Link", "MultiSelectList"].includes(candidate.fieldtype)
					&& linkAvailability.get(candidate.fieldname))) {
					const input = getFilterInput(filter.fieldname);
					const list = form.querySelector(`#report-link-options-${filter.fieldname}`);
					if (!input || !list) continue;
					const isMulti = filter.fieldtype === "MultiSelectList";
					const setExpanded = (expanded) => {
						list.hidden = !expanded;
						input.setAttribute("aria-expanded", String(expanded));
						if (!expanded) input.removeAttribute("aria-activedescendant");
					};
					const positionList = () => {
						if (list.hidden || !input.isConnected) return;
						const rect = input.getBoundingClientRect();
						list.style.left = `${Math.max(8, rect.left)}px`;
						list.style.width = `${rect.width}px`;
						list.style.top = `${rect.bottom + 4}px`;
					};
					const selectOption = (option) => {
						const selected = multiFilterValues.get(filter.fieldname) || [];
						const value = option.dataset.linkValue;
						if (isMulti) {
							const nextValues = selected.includes(value)
								? selected.filter((item) => item !== value) : [...selected, value];
							multiFilterValues.set(filter.fieldname, nextValues);
							if (!nextValues.includes(value)) multiFilterLabels.get(filter.fieldname)?.delete(value);
							else multiFilterLabels.get(filter.fieldname)?.set(value, option.dataset.linkLabel || value);
							renderMultiFilterValues(filter);
							input.value = "";
						} else {
							input.value = value;
							input.dataset.reportLinkSelectedValue = value;
							input.setCustomValidity("");
						}
						setExpanded(false);
						input.dispatchEvent(new Event("change", { bubbles: true }));
						input.focus();
					};
					const loadOptions = async (queryText = input.value.trim()) => {
						const sequence = (input.lookupSequence || 0) + 1;
						input.lookupSequence = sequence;
						const textAtRequest = input.value.trim();
						const contextAtRequest = JSON.stringify(collectFilters());
						try {
							const options = await reportLinkOptions(filter, queryText);
							if (sequence !== input.lookupSequence || !input.isConnected
								|| textAtRequest !== input.value.trim() || contextAtRequest !== JSON.stringify(collectFilters())
								|| document.activeElement !== input) return;
							list.innerHTML = (options || []).map((option, index) => {
								const value = typeof option === "string" ? option : option.value;
								const label = typeof option === "string" ? option : option.label || option.value;
								const description = typeof option === "string" ? "" : option.description;
								if (isMulti) multiFilterLabels.get(filter.fieldname)?.set(value, label);
								const selected = isMulti && (multiFilterValues.get(filter.fieldname) || []).includes(value);
								return `<button id="${list.id}-option-${index}" class="portal-link-option" type="button" role="option"
									aria-selected="${selected}" data-report-link-option="${index}" data-link-value="${escapeHtml(value)}" data-link-label="${escapeHtml(label)}">
									<span>${escapeHtml(label)}</span>${description ? `<small>${escapeHtml(description)}</small>` : ""}</button>`;
							}).join("");
							setExpanded(Boolean(options?.length));
							positionList();
						} catch (error) {
							if (sequence !== input.lookupSequence || !input.isConnected) return;
							const feedback = form.querySelector(".form-feedback");
							if (feedback) feedback.textContent = permissionError(error)
								? `${filter.label || formatLabel(filter.fieldname)} suggestions are unavailable under your ${filter.options} permissions.`
								: `${filter.label || formatLabel(filter.fieldname)} suggestions failed. ${errorMessage(error)}`;
							setExpanded(false);
						}
					};
					list.addEventListener("mousedown", (event) => event.preventDefault());
					list.addEventListener("click", (event) => {
						const option = event.target.closest("[data-report-link-option]");
						if (option) selectOption(option);
					});
					input.addEventListener("focus", () => loadOptions(""));
					input.addEventListener("input", () => {
						if (!isMulti && input.dataset.reportLinkSelectedValue !== input.value.trim()) {
							delete input.dataset.reportLinkSelectedValue;
						}
						input.setCustomValidity("");
						loadOptions();
					});
					input.addEventListener("keydown", (event) => {
						const options = [...list.querySelectorAll("[data-report-link-option]")];
						const activeIndex = options.findIndex((option) => option.getAttribute("aria-selected") === "true");
						if (event.key === "Escape") setExpanded(false);
						else if (event.key === "ArrowDown" && options.length) {
							event.preventDefault();
							const nextIndex = (activeIndex + 1) % options.length;
							options.forEach((option, index) => option.setAttribute("aria-selected", String(index === nextIndex)));
							input.setAttribute("aria-activedescendant", `${list.id}-option-${nextIndex}`);
						} else if (event.key === "ArrowUp" && options.length) {
							event.preventDefault();
							const nextIndex = activeIndex <= 0 ? options.length - 1 : activeIndex - 1;
							options.forEach((option, index) => option.setAttribute("aria-selected", String(index === nextIndex)));
							input.setAttribute("aria-activedescendant", `${list.id}-option-${nextIndex}`);
						} else if (event.key === "Enter" && !list.hidden && options.length) {
							event.preventDefault();
							selectOption(options[activeIndex < 0 ? 0 : activeIndex]);
						}
					});
					input.addEventListener("blur", () => window.setTimeout(() => setExpanded(false), 120));
					window.addEventListener("resize", positionList);
					document.addEventListener("scroll", positionList, true);
				}
			};
			const runReport = async () => {
				if (unavailableRequiredFilters.length) {
					target.innerHTML = emptyState("Required filter unavailable", filterAvailabilityMessage);
					return;
				}
				for (const filter of filters.filter((candidate) => candidate.fieldtype === "Link")) {
					const input = getFilterInput(filter.fieldname);
					if (input) input.setCustomValidity(input.value.trim()
						&& input.dataset.reportLinkSelectedValue !== input.value.trim()
						? `Choose a permitted ${filter.options} value from the suggestions.` : "");
				}
				if (!form.reportValidity()) return;
				const request = ++requestSequence;
				const values = collectFilters();
				updateRoute({ filters: values });
				const submit = form.querySelector('[type="submit"]');
				submit.disabled = true;
				target.innerHTML = `<p class="loading-state">Running report…</p>`;
				try {
					const report = await call("frappe.desk.query_report.run", { report_name: reportName, filters: values });
					if (request === requestSequence && form.isConnected && isCurrentView(viewToken)) {
						target.innerHTML = buildReportTable(report);
						lastDataRefresh = Date.now();
					}
				} catch (error) {
					if (request === requestSequence && form.isConnected && isCurrentView(viewToken)) {
						target.innerHTML = emptyState(permissionError(error) ? "Access restricted" : "Report failed", errorMessage(error));
						if (!permissionError(error)) {
							showAlert(`Report failed. ${errorMessage(error)}`, {
								label: "Retry",
								onClick: () => runReport(),
							});
						}
					}
				} finally {
					if (request === requestSequence && form.isConnected && isCurrentView(viewToken)) submit.disabled = false;
				}
			};
			form.addEventListener("submit", async (event) => {
				event.preventDefault();
				await runReport();
			});
			form.addEventListener("change", (event) => {
				if (!event.target.matches("input, select")) return;
				clearTimeout(filterChangeTimer);
				filterChangeTimer = window.setTimeout(runReport, 180);
			});
			setupReportLinkInputs();
			form.addEventListener("click", (event) => {
				const remove = event.target.closest("[data-remove-report-filter-value]");
				if (!remove) return;
				const filter = filters.find((candidate) => candidate.fieldname === remove.dataset.removeReportFilterValue);
				if (!filter) return;
				multiFilterValues.set(filter.fieldname, (multiFilterValues.get(filter.fieldname) || [])
					.filter((value) => value !== remove.dataset.reportFilterValue));
				renderMultiFilterValues(filter);
				getFilterInput(filter.fieldname)?.dispatchEvent(new Event("change", { bubbles: true }));
			});
			form.querySelector("[data-reset-report-filters]").addEventListener("click", () => {
				filters.forEach((filter) => {
					const input = getFilterInput(filter.fieldname);
					if (filter.fieldtype === "MultiSelectList") {
						multiFilterValues.set(filter.fieldname, [...reportFilterDefault(filter)]);
						multiFilterLabels.get(filter.fieldname)?.clear();
						renderMultiFilterValues(filter);
						return;
					}
					if (!input) return;
					if (input.type === "checkbox") input.checked = Boolean(filter.default);
					else {
						input.value = reportFilterDefault(filter);
						if (filter.fieldtype === "Link") {
							if (input.value) input.dataset.reportLinkSelectedValue = input.value;
							else delete input.dataset.reportLinkSelectedValue;
						}
					}
				});
				runReport();
			});
			currentView = { type: "report", reportName, filters: collectFilters(), refresh: runReport, sequence: viewToken };
			await runReport();
		} catch (error) {
			if (isCurrentView(viewToken)) {
				content.innerHTML = emptyState(permissionError(error) ? "Access restricted" : "Report unavailable", errorMessage(error));
				if (!permissionError(error)) {
					showAlert(`Report unavailable. ${errorMessage(error)}`, {
						label: "Retry",
						onClick: () => renderReportView(reportName, history.state?.smartbuy?.route?.filters || {}),
					});
				}
			}
		}
	};

	const renderDiscussionForm = (doctype, name) => {
		if (doctype !== "Opportunity") return renderRecordView(doctype, name);
		const activeRoute = history.state?.smartbuy?.route;
		const returnRoute = activeRoute?.type === "record" ? activeRoute.returnRoute : activeRoute;
		beginView({ type: "discussion", doctype, name, returnRoute });
		content.innerHTML = section("Add CRM Note", `Record a CRM Note against ${doctype}: ${name}.`, `
			<form id="portal-comment-form" class="portal-form">
				<label class="portal-field"><span>CRM Note</span><textarea name="content" required maxlength="10000"></textarea></label>
				<div id="comment-feedback" class="form-feedback" role="status" aria-live="polite"></div>
				<div class="form-actions"><button class="button button-primary" type="submit">Save CRM Note</button>
					<button class="button button-light" type="button" data-cancel-discussion-doctype="${escapeHtml(doctype)}" data-cancel-discussion-name="${escapeHtml(name)}">Cancel</button></div>
			</form>`);
		content.querySelector("#portal-comment-form").addEventListener("submit", async (event) => {
			event.preventDefault();
			const form = event.currentTarget;
			const submit = form.querySelector('[type="submit"]');
			const feedback = form.querySelector("#comment-feedback");
			const note = form.elements.content.value.trim();
			if (!note) {
				feedback.textContent = "Enter a CRM Note before saving.";
				return;
			}
			submit.disabled = true;
			feedback.textContent = "Saving CRM Note…";
			try {
				if (!await hasPermission(doctype, "write", name)) throw permissionDenied();
				const opportunity = await call("frappe.client.get", { doctype, name });
				await call("run_doc_method", {
					docs: opportunity,
					method: "add_note",
					args: { note },
				});
				replaceRoute({ type: "record", doctype, name, returnRoute });
				await renderRecordView(doctype, name);
				showAlert("CRM Note saved.");
			} catch (error) {
				feedback.textContent = errorMessage(error);
				submit.disabled = false;
			}
		});
	};

	const mapRecord = async (button) => {
		const { mapMethod: method, mapSourceDoctype: sourceDoctype, mapSourceName: sourceName, mapTarget: target } = button.dataset;
		const supplier = button.dataset.mapRequiresSupplier === "1"
			? content.querySelector("[data-map-supplier]")?.value
			: "";
		if (button.dataset.mapRequiresSupplier === "1" && !supplier) {
			content.querySelector("[data-map-supplier]")?.reportValidity();
			return;
		}
		button.disabled = true;
		try {
			if (!await hasPermission(target, "create")) throw new Error(`Your current permissions do not allow creating ${target}.`);
			const args = target === "Payment Entry"
				? { dt: sourceDoctype, dn: sourceName }
				: { source_name: sourceName };
			if (supplier) args.for_supplier = supplier;
			const mapped = await call(method, args);
			const doc = mapped?.doc || mapped;
			if (!doc || typeof doc !== "object") throw new Error(`ERPNext did not return a ${target} draft.`);
			doc.doctype ||= target;
			const requiresItems = [
				"Quotation|Sales Order",
				"Quotation|Sales Invoice",
				"Sales Order|Delivery Note",
				"Sales Order|Sales Invoice",
				"Delivery Note|Sales Invoice",
				"Purchase Receipt|Purchase Invoice",
				"Material Request|Request for Quotation",
				"Material Request|Purchase Order",
				"Request for Quotation|Supplier Quotation",
				"Supplier Quotation|Purchase Order",
				"Purchase Order|Purchase Receipt",
				"Purchase Order|Purchase Invoice",
			].includes(`${sourceDoctype}|${target}`);
			if (requiresItems && Array.isArray(doc.items) && !doc.items.length) {
				throw new Error("ERPNext found no remaining eligible items to map from this document.");
			}
			await renderDocumentEditor(target, "", doc);
		} catch (error) {
			button.disabled = false;
			showAlert(errorMessage(error));
		}
	};

	const renderMeetingForm = async (doctype, name) => {
		const start = new Date();
		const end = new Date(start.getTime() + 60 * 60 * 1000);
		const toLocalInput = (date) => {
			const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
			return local.toISOString().slice(0, 16);
		};
		await renderDocumentEditor("Event", "", {
			doctype: "Event",
			event_type: "Private",
			starts_on: toLocalInput(start),
			ends_on: toLocalInput(end),
			reference_doctype: doctype,
			reference_docname: name,
		});
	};

	const renderRecordsSection = async (doctype, options = {}) => {
		const standalone = Boolean(options?.standalone);
		const viewSequence = Number.isInteger(options?.sequence) ? options.sequence : null;
		const savedFilters = options?.filters || {};
		const isActiveView = () => viewSequence === null || isCurrentView(viewSequence);
		const fields = recordDefinitions[doctype] || ["name", "modified"];
		let canRead;
		try {
			canRead = await hasPermission(doctype, "read");
		} catch (error) {
			if (permissionError(error)) {
				canRead = false;
			} else {
				showAlert(`Could not check ${doctype} read permission. ${errorMessage(error)}`);
				return;
			}
		}
		if (!isActiveView()) return;
		if (!canRead) {
			if (standalone) content.innerHTML = emptyState("Access restricted", errorMessage(permissionDenied()));
			return;
		}
		const sectionId = `records-${slugify(doctype)}`;
		const body = `<div id="${sectionId}" class="loading-state">Loading permitted records…</div>`;
		const actions = `${deskAction(doctype)}${standalone
			? `<button class="button button-light" type="button" data-return-workspace="${escapeHtml(currentWorkspace)}">Back</button>`
			: ""}`;
		if (standalone) {
			content.innerHTML = section(doctype, "Search, filter, sort, and page through records permitted by ERPNext.", body, actions);
		} else {
			content.insertAdjacentHTML("beforeend", section(
				doctype,
				"Search, filter, sort, and page through records permitted by ERPNext.",
				body,
				actions,
			));
		}
		const target = content.querySelector(`#${sectionId}`);
		const isActive = () => isActiveView() && target?.isConnected;
		try {
			if (!isActive()) return;
			const listFields = await permittedListFields(doctype, fields);
			const { meta } = await loadMetaBundle(doctype);
			if (!isActive()) return;
			const standardFilterFields = (meta.fields || [])
				.filter((field) => field.in_standard_filter
					&& !field.hidden
					&& !["Table", "Table MultiSelect", "Button", "HTML", "Password", "Attach", "Attach Image", "Signature"].includes(field.fieldtype)
					&& fieldPermission(meta, field, "read", {}))
				.map((field) => field.fieldname);
			const filterFields = [...new Set([...listFields, ...standardFilterFields])];
			const isRfqList = doctype === "Request for Quotation";
			const readableRfqField = (fieldname, fieldtype = null) => {
				const field = (meta.fields || []).find((candidate) => candidate.fieldname === fieldname);
				return field && (!field.hidden || field.in_standard_filter) && (!fieldtype || field.fieldtype === fieldtype)
					&& fieldPermission(meta, field, "read", {}) ? field : null;
			};
			const rfqStatusField = isRfqList ? readableRfqField("status", "Select") : null;
			const rfqDateFields = isRfqList ? [
				{ fieldname: "transaction_date", label: "Transaction date" },
				{ fieldname: "schedule_date", label: "Required date" },
			].map((definition) => ({ ...definition, field: readableRfqField(definition.fieldname, "Date") }))
				.filter((definition) => definition.field) : [];
			const rfqLinkFields = [];
			if (isRfqList) {
				for (const fieldname of ["vendor", "company"]) {
					const field = readableRfqField(fieldname, "Link");
					if (!field?.options) continue;
					try {
						if (await hasPermission(field.options, "read")) {
							rfqLinkFields.push({ fieldname, label: field.label || formatLabel(fieldname), options: field.options, field });
						}
					} catch (error) {
						if (!permissionError(error)) throw error;
					}
				}
			}
			const permittedRfqFilterFields = [
				rfqStatusField?.fieldname,
				...rfqLinkFields.map((definition) => definition.fieldname),
				...rfqDateFields.map((definition) => definition.fieldname),
			].filter(Boolean);
			const fieldOptions = filterFields.map((fieldname) => {
				const field = meta.fields?.find((candidate) => candidate.fieldname === fieldname);
				return `<option value="${escapeHtml(fieldname)}">${escapeHtml(field?.label || formatLabel(fieldname))}</option>`;
			}).join("");
			const rfqLinkFilterHtml = rfqLinkFields.map((definition) => {
				const fieldname = escapeHtml(definition.fieldname);
				const suggestionId = `link-options-rfq-list-${fieldname}`;
				return `<label>${escapeHtml(definition.label)}<span class="portal-link-control">
					<input type="text" data-rfq-filter="${fieldname}" data-list-filter="${fieldname}"
						data-link-suggestion-id="${suggestionId}" data-link-doctype="${escapeHtml(definition.options)}"
						data-link-filters="[]" role="combobox" aria-autocomplete="list" aria-haspopup="listbox"
						aria-expanded="false" aria-controls="${suggestionId}" autocomplete="off">
					<div id="${suggestionId}" class="portal-link-suggestions" role="listbox" hidden></div>
				</span></label>`;
			}).join("");
			const rfqStatusFilterHtml = rfqStatusField
				? `<label>Status<select data-rfq-filter="status"><option value="">Any status</option>${String(rfqStatusField.options || "").split("\n").filter(Boolean).map((option) => `<option value="${escapeHtml(option)}">${escapeHtml(option)}</option>`).join("")}</select></label>`
				: "";
			const rfqDateFilterHtml = rfqDateFields.map(({ fieldname, label }) => `
				<label>${escapeHtml(label)} from<input type="date" data-rfq-filter="${escapeHtml(`${fieldname}_from`)}"></label>
				<label>${escapeHtml(label)} to<input type="date" data-rfq-filter="${escapeHtml(`${fieldname}_to`)}"></label>`).join("");
			const searchableFields = listFields.filter((fieldname) => {
				if (fieldname === "name") return true;
				const field = meta.fields?.find((candidate) => candidate.fieldname === fieldname);
				return ["Data", "Link", "Dynamic Link", "Select", "Text", "Small Text", "Long Text"].includes(field?.fieldtype);
			});
			const pageSize = 12;
			target.innerHTML = `<form class="record-list-controls" aria-label="Filter ${escapeHtml(doctype)} records">
					<label>Search<input type="search" data-list-search placeholder="Search permitted fields"></label>
					${isRfqList ? `${rfqStatusFilterHtml}${rfqLinkFilterHtml}${rfqDateFilterHtml}` : `<label>Filter field<select data-list-filter-field><option value="">No filter</option>${fieldOptions}</select></label>
					<label>Match<select data-list-filter-operator>
						<option value="=">is</option><option value="!=">is not</option><option value="like">contains</option>
						<option value=">">greater than</option><option value="<">less than</option>
					</select></label>
					<label>Value<input type="text" data-list-filter-value></label>`}
					<label>Sort by<select data-list-sort-field>${fieldOptions}</select></label>
					<label>Direction<select data-list-sort-direction><option value="desc">Newest first</option><option value="asc">Oldest first</option></select></label>
					<div class="record-list-actions">
						<button class="button button-primary" type="submit">Apply</button>
						<button class="button button-light" type="button" data-list-reset>Reset</button>
					</div>
					${isRfqList ? '<p class="form-feedback" role="status" aria-live="polite"></p>' : ""}
				</form>
				<div class="record-list-results" aria-live="polite"></div>
				<div class="record-list-pagination" aria-live="polite"></div>`;
			const form = target.querySelector(".record-list-controls");
			const results = target.querySelector(".record-list-results");
			const pagination = target.querySelector(".record-list-pagination");
			const sortFieldSelect = form.querySelector("[data-list-sort-field]");
			const defaultSortField = listFields.includes("modified") ? "modified" : listFields[0];
			const initialFilterField = filterFields.includes(savedFilters.filterField) ? savedFilters.filterField : "";
			form.querySelector("[data-list-search]").value = typeof savedFilters.query === "string" ? savedFilters.query : "";
			if (!isRfqList) {
				form.querySelector("[data-list-filter-field]").value = initialFilterField;
				form.querySelector("[data-list-filter-operator]").value = ["=", "!=", "like", ">", "<"].includes(savedFilters.filterOperator)
					? savedFilters.filterOperator
					: "=";
				form.querySelector("[data-list-filter-value]").value = typeof savedFilters.filterValue === "string" ? savedFilters.filterValue : "";
			} else {
				const restoredRfqFilters = savedFilters.rfqFilters || {};
				form.querySelectorAll("[data-rfq-filter]").forEach((input) => {
					const value = typeof restoredRfqFilters[input.dataset.rfqFilter] === "string"
						? restoredRfqFilters[input.dataset.rfqFilter] : "";
					input.value = value;
					if (input.dataset.listFilter && value) input.dataset.linkSelectedValue = value;
				});
			}
			sortFieldSelect.value = filterFields.includes(savedFilters.sortField) ? savedFilters.sortField : defaultSortField;
			form.querySelector("[data-list-sort-direction]").value = savedFilters.direction === "asc" ? "asc" : "desc";
			let page = Number.isInteger(savedFilters.page) && savedFilters.page >= 0 ? savedFilters.page : 0;
			let requestSequence = 0;
			const collectRfqFilters = () => Object.fromEntries([...form.querySelectorAll("[data-rfq-filter]")]
				.map((input) => [input.dataset.rfqFilter, input.dataset.listFilter
					? input.dataset.linkSelectedValue === input.value.trim() ? input.value.trim() : ""
					: input.value.trim()]));
			const persistListState = () => updateRoute({
				filters: {
					query: form.querySelector("[data-list-search]").value,
					...(isRfqList ? { rfqFilters: collectRfqFilters() } : {
						filterField: form.querySelector("[data-list-filter-field]").value,
						filterOperator: form.querySelector("[data-list-filter-operator]").value,
						filterValue: form.querySelector("[data-list-filter-value]").value,
					}),
					sortField: sortFieldSelect.value,
					direction: form.querySelector("[data-list-sort-direction]").value,
					page,
				},
			});
			const loadPage = async (requestedPage = 0) => {
				page = requestedPage;
				persistListState();
				const sequence = ++requestSequence;
				results.innerHTML = `<div class="loading-state">Loading permitted records…</div>`;
				const query = form.querySelector("[data-list-search]").value.trim();
				const selectedFilterField = isRfqList ? "" : form.querySelector("[data-list-filter-field]").value;
				const filterField = filterFields.includes(selectedFilterField) ? selectedFilterField : "";
				const filterOperator = isRfqList ? "=" : form.querySelector("[data-list-filter-operator]").value;
				const filterValue = isRfqList ? "" : form.querySelector("[data-list-filter-value]").value;
				const selectedSortField = sortFieldSelect.value;
				const sortField = filterFields.includes(selectedSortField) ? selectedSortField : "modified";
				const direction = form.querySelector("[data-list-sort-direction]").value === "asc" ? "asc" : "desc";
				const filters = filterField && filterValue !== ""
					? [[doctype, filterField, filterOperator, filterOperator === "like" ? `%${filterValue}%` : filterValue]]
					: [];
				if (isRfqList) {
					filters.push(...buildRfqListFilters(collectRfqFilters(), permittedRfqFilterFields));
				}
				const orFilters = query
					? searchableFields.map((fieldname) => [doctype, fieldname, "like", `%${query}%`])
					: [];
				try {
					const rows = await getRecords(doctype, filters, listFields, pageSize + 1, page * pageSize, `${sortField} ${direction}`, orFilters);
					if (sequence !== requestSequence || !isActive()) return;
					const visibleRows = (rows || []).slice(0, pageSize);
					if (visibleRows.length) {
						results.innerHTML = buildTable(doctype, visibleRows, listFields.filter((field) => field !== "modified"));
					} else {
						const filtersActive = Boolean(query || (filterField && filterValue !== "")
							|| (isRfqList && Object.values(collectRfqFilters()).some(Boolean)));
						let canCreate = false;
						let createPermissionError = null;
						try {
							canCreate = await hasPermission(doctype, "create");
						} catch (error) {
							if (!permissionError(error)) createPermissionError = error;
						}
						if (sequence !== requestSequence || !isActive()) return;
						const emptyActions = [
							filtersActive ? `<button class="button button-light" type="button" data-list-clear>Clear filters</button>` : "",
							canCreate ? `<button class="button button-primary" type="button" data-list-new>New ${escapeHtml(doctype)}</button>` : "",
						].filter(Boolean).join("");
						results.innerHTML = `${emptyState(
							filtersActive ? "No matching records" : "No records found",
							filtersActive ? "Clear the current search or filters to see more records." : `There are no ${escapeHtml(doctype)} records visible to you.`,
						)}${emptyActions ? `<div class="record-list-actions">${emptyActions}</div>` : ""}`;
						if (createPermissionError) {
							showAlert(`Could not check create permission. ${errorMessage(createPermissionError)}`, {
								label: "Retry",
								onClick: () => loadPage(page),
							});
						}
					}
					pagination.innerHTML = `<span>Page ${page + 1} · ${visibleRows.length} records</span>
						<div class="record-list-actions">
							<button class="button button-light" type="button" data-list-page="${page - 1}" ${page === 0 ? "disabled" : ""}>Previous</button>
							<button class="button button-light" type="button" data-list-page="${page + 1}" ${(rows || []).length <= pageSize ? "disabled" : ""}>Next</button>
						</div>`;
					lastDataRefresh = Date.now();
				} catch (error) {
					if (sequence !== requestSequence || !target.isConnected) return;
					results.innerHTML = emptyState(permissionError(error) ? "Access restricted" : "Unable to load records", errorMessage(error));
					pagination.replaceChildren();
					if (!permissionError(error)) {
						showAlert(`Records unavailable. ${errorMessage(error)}`, {
							label: "Retry",
							onClick: () => loadPage(page),
						});
					}
				}
			};
			form.addEventListener("submit", (event) => {
				event.preventDefault();
				loadPage(0);
			});
			if (isRfqList) setupLinkInputs(form, { doctype });
			form.addEventListener("input", (event) => {
				if (isRfqList && event.target.dataset.listFilter
					&& event.target.dataset.linkSelectedValue !== event.target.value.trim()) {
					delete event.target.dataset.linkSelectedValue;
				}
				persistListState();
				if (isRfqList && event.target.matches("[data-list-search]")) {
					clearTimeout(form.searchTimer);
					form.searchTimer = window.setTimeout(() => loadPage(0), 220);
				}
			});
			form.addEventListener("change", (event) => {
				persistListState();
				if (isRfqList && !event.target.matches("[data-list-search]")) loadPage(0);
			});
			form.querySelector("[data-list-reset]").addEventListener("click", () => {
				form.reset();
				sortFieldSelect.value = defaultSortField;
				loadPage(0);
			});
			results.addEventListener("click", (event) => {
				if (event.target.closest("[data-list-clear]")) {
					form.reset();
					sortFieldSelect.value = defaultSortField;
					loadPage(0);
				} else if (event.target.closest("[data-list-new]")) {
					renderDocumentEditor(doctype);
				}
			});
			pagination.addEventListener("click", (event) => {
				const button = event.target.closest("[data-list-page]");
				if (button && !button.disabled) loadPage(Number(button.dataset.listPage));
			});
			await loadPage(page);
		} catch (error) {
			if (isActive()) target.innerHTML = emptyState(permissionError(error) ? "Access restricted" : "Unable to load records", errorMessage(error));
			if (isActive() && !permissionError(error)) {
				showAlert(`Records unavailable. ${errorMessage(error)}`, {
					label: "Retry",
					onClick: () => standalone
						? renderRecordsView(doctype, history.state?.smartbuy?.route?.filters || {})
						: loadWorkspace(currentWorkspace),
				});
			}
		}
	};

	const renderRecordsView = async (doctype, savedFilters = {}) => {
		const sequence = beginView({
			type: "records",
			doctype,
			filters: savedFilters,
			refresh: () => renderRecordsView(doctype, history.state?.smartbuy?.route?.filters || {}),
		});
		await renderRecordsSection(doctype, { standalone: true, sequence, filters: savedFilters });
	};

	const renderWorkflowActions = async (button) => {
		const { workflowDoctype: doctype, workflowName: name } = button.dataset;
		button.disabled = true;
		button.textContent = "Checking…";
		try {
			const transitions = await call("frappe.model.workflow.get_transitions", { doc: { doctype, name } });
			if (!transitions?.length) {
				button.textContent = "No actions available";
				return;
			}
			const actionGroup = document.createElement("span");
			actionGroup.className = "workflow-choices";
			actionGroup.setAttribute("aria-label", `Available workflow actions for ${name}`);
			actionGroup.innerHTML = transitions.map((transition) => `
				<button class="table-action" type="button" data-workflow-action="${escapeHtml(transition.action)}"
					data-workflow-doctype="${escapeHtml(doctype)}" data-workflow-name="${escapeHtml(name)}">
					${escapeHtml(transition.action)}
				</button>`).join("");
			button.replaceWith(actionGroup);
		} catch (error) {
			button.textContent = "Workflow actions";
			button.disabled = false;
			showAlert(errorMessage(error));
		}
	};

	const applyWorkflowAction = async (button) => {
		const { workflowDoctype: doctype, workflowName: name, workflowAction: action } = button.dataset;
		const confirmed = window.confirm(`Apply “${action}” to ${name}? ERPNext will recheck the document state and your permissions.`);
		if (!confirmed) return;
		button.disabled = true;
		try {
			await call("frappe.model.workflow.apply_workflow", {
				doc: { doctype, name },
				action,
			});
			await renderRecordView(doctype, name);
			showAlert(`${action} completed for ${name}. The view has been refreshed from ERPNext.`);
		} catch (error) {
			button.disabled = false;
			showAlert(errorMessage(error));
		}
	};

	const submitDocument = async (button) => {
		const { submitDoctype: doctype, submitName: name } = button.dataset;
		if (!window.confirm(`Submit ${name}? ERPNext will recheck the document state and your permissions.`)) return;
		button.disabled = true;
		button.textContent = "Submitting…";
		try {
			const [doc, { meta }] = await Promise.all([
				call("frappe.client.get", { doctype, name }),
				loadMetaBundle(doctype),
			]);
			if (!meta.is_submittable
				|| Number(doc.docstatus) !== 0
				|| !await hasPermission(doctype, "submit", name)) {
				throw permissionDenied();
			}
			await call("frappe.client.submit", { doc });
			await renderRecordView(doctype, name);
			showAlert(`${doctype} ${name} submitted successfully.`);
		} catch (error) {
			button.disabled = false;
			button.textContent = "Submit";
			showAlert(errorMessage(error));
		}
	};

	const openCardDrilldown = async (button) => {
		const card = button.dataset.cardName
			? cardDefinitions.find((candidate) => candidate.name === button.dataset.cardName)
			: cardDefinitions[Number(button.dataset.cardIndex)];
		if (!card) return;
		const viewToken = beginView({ type: "cardRows", cardName: card.name });
		button.disabled = true;
		const previous = currentWorkspace;
		try {
			const result = await cardValue(card);
			if (!isCurrentView(viewToken)) return;
			const fields = await permittedListFields(card.doctype, recordDefinitions[card.doctype]);
			if (!isCurrentView(viewToken)) return;
			const { meta } = await loadMetaBundle(card.doctype);
			if (!isCurrentView(viewToken)) return;
			const fieldOptions = fields.map((fieldname) => {
				const field = meta.fields?.find((candidate) => candidate.fieldname === fieldname);
				return `<option value="${escapeHtml(fieldname)}">${escapeHtml(field?.label || formatLabel(fieldname))}</option>`;
			}).join("");
			content.innerHTML = section(
				`${card.label} · drill-down`,
				"Saved card filters remain applied. Add temporary filters for this view without changing the shared card.",
				`<form id="card-view-filters" class="view-filter-form">
					<div class="view-filter-list"></div>
					<div class="form-actions"><button class="button button-light" type="button" data-add-view-filter>Add filter</button>
						<button class="button button-primary" type="submit">Apply filters</button>
						<button class="button button-light" type="button" data-reset-view-filters>Reset view filters</button></div>
				</form>
				<div id="card-drilldown-content" class="loading-state">Loading permitted records…</div>`,
				`<button class="button button-light" type="button" data-return-workspace="${escapeHtml(previous)}">Back to ${escapeHtml(pageDefinitions[previous]?.title || "Overview")}</button>`,
			);
			const form = content.querySelector("#card-view-filters");
			const filterList = form.querySelector(".view-filter-list");
			const target = content.querySelector("#card-drilldown-content");
			const makeFilterRow = () => {
				const row = document.createElement("div");
				row.className = "view-filter-row";
				row.innerHTML = `<label><span>Field</span><select data-view-filter-field><option value="">Choose field</option>${fieldOptions}</select></label>
					<label><span>Match</span><select data-view-filter-operator>
						<option value="=">is</option><option value="!=">is not</option><option value="like">contains</option>
						<option value=">">greater than</option><option value="<">less than</option><option value="is">is set</option>
					</select></label>
					<label><span>Value</span><input type="text" data-view-filter-value></label>
					<button class="table-action" type="button" data-remove-view-filter aria-label="Remove filter">Remove</button>`;
				filterList.appendChild(row);
			};
			let requestSequence = 0;
			const run = async () => {
				const sequence = ++requestSequence;
				const extraFilters = [...filterList.querySelectorAll(".view-filter-row")].flatMap((row) => {
					const field = row.querySelector("[data-view-filter-field]").value;
					const operator = row.querySelector("[data-view-filter-operator]").value;
					const value = row.querySelector("[data-view-filter-value]").value;
					return field && (operator === "is" || value !== "")
						? [[card.doctype, field, operator, operator === "is" ? "set" : value]]
						: [];
				});
				target.innerHTML = `<p class="loading-state">Loading records…</p>`;
				try {
					const rows = await getRecords(card.doctype, [...(result.filters || []), ...extraFilters], fields, 30);
					if (sequence === requestSequence && form.isConnected && isCurrentView(viewToken)) {
						target.innerHTML = buildTable(card.doctype, rows || [], fields.filter((field) => field !== "modified"));
						lastDataRefresh = Date.now();
					}
				} catch (error) {
					if (sequence === requestSequence && form.isConnected && isCurrentView(viewToken)) {
						target.innerHTML = emptyState(permissionError(error) ? "Access restricted" : "Unable to open the drill-down", errorMessage(error));
						if (!permissionError(error)) {
							showAlert(`Drill-down unavailable. ${errorMessage(error)}`, {
								label: "Retry",
								onClick: () => run(),
							});
						}
					}
				}
			};
			form.addEventListener("submit", (event) => {
				event.preventDefault();
				run();
			});
			form.addEventListener("click", (event) => {
				if (event.target.closest("[data-add-view-filter]")) makeFilterRow();
				if (event.target.closest("[data-remove-view-filter]")) event.target.closest(".view-filter-row").remove();
			});
			form.addEventListener("change", (event) => {
				if (event.target.matches("[data-view-filter-field], [data-view-filter-operator]")) run();
			});
			form.addEventListener("input", (event) => {
				if (!event.target.matches("[data-view-filter-value]")) return;
				clearTimeout(form.filterTimer);
				form.filterTimer = window.setTimeout(run, 250);
			});
			form.querySelector("[data-reset-view-filters]").addEventListener("click", () => {
				filterList.replaceChildren();
				run();
			});
			currentView = { type: "drilldown", refresh: run, sequence: viewToken };
			await run();
		} catch (error) {
			if (isCurrentView(viewToken)) content.innerHTML = emptyState(permissionError(error) ? "Access restricted" : "Unable to open the drill-down", errorMessage(error));
		} finally {
			button.disabled = false;
		}
	};

	const openChartDrilldown = async (button) => {
		const { chartDoctype: doctype, chartField: field, chartValue: value } = button.dataset;
		const viewToken = beginView({ type: "chartRows", doctype, field, value, filters: button.dataset.chartFilters || "[]" });
		try {
			const baseFilters = JSON.parse(button.dataset.chartFilters || "[]");
			const categoryFilter = value ? [doctype, field, "=", value] : [doctype, field, "is", "not set"];
			const fields = await permittedListFields(doctype, recordDefinitions[doctype] || ["name"]);
			if (!isCurrentView(viewToken)) return;
			const rows = await getRecords(doctype, [...baseFilters, categoryFilter], fields, 30);
			if (!isCurrentView(viewToken)) return;
			content.innerHTML = section(
				`${formatLabel(field)} · ${value || "Not specified"}`,
				"Records match the saved chart filters and this category; Frappe applies your current read permissions.",
				`<div id="chart-drilldown-results">${buildTable(doctype, rows || [], fields.filter((column) => column !== "modified"))}</div>`,
				`<button class="button button-light" type="button" data-return-workspace="${escapeHtml(currentWorkspace)}">Back to ${escapeHtml(pageDefinitions[currentWorkspace]?.title || "Overview")}</button>`,
			);
			currentView = {
				type: "drilldown",
				sequence: viewToken,
				refresh: async () => {
					const refreshedRows = await getRecords(doctype, [...baseFilters, categoryFilter], fields, 30);
					if (isCurrentView(viewToken)) {
						const target = content.querySelector("#chart-drilldown-results");
						if (target) target.innerHTML = buildTable(doctype, refreshedRows || [], fields.filter((column) => column !== "modified"));
						lastDataRefresh = Date.now();
					}
				},
			};
			lastDataRefresh = Date.now();
		} catch (error) {
			if (isCurrentView(viewToken)) {
				content.innerHTML = emptyState(permissionError(error) ? "Access restricted" : "Unable to open the chart category", errorMessage(error));
				if (!permissionError(error)) {
					showAlert(`Chart drill-down unavailable. ${errorMessage(error)}`, {
						label: "Retry",
						onClick: () => loadWorkspace(currentWorkspace),
					});
				}
			}
		}
	};

	const renderFollowupReport = async () => {
		try {
			await call("frappe.desk.query_report.get_script", {
				report_name: "SmartBuy Opportunity Follow-up Status",
			});
		} catch (error) {
			if (!permissionError(error)) showAlert(`Follow-up report is unavailable. ${errorMessage(error)}`);
			return;
		}
		const targetId = "followup-report-content";
		content.insertAdjacentHTML("beforeend", section(
			"Opportunity follow-up status",
			"Inactivity uses CRM Notes, completed Meetings, and Communications; changing the next follow-up date alone is not a customer interaction.",
			`<div id="${targetId}" class="loading-state">Loading report…</div>`,
			`<a class="portal-link" href="/app/query-report/SmartBuy%20Opportunity%20Follow-up%20Status">Open report in Desk</a>`,
		));
		const target = content.querySelector(`#${targetId}`);
		try {
			const report = await call("frappe.desk.query_report.run", {
				report_name: "SmartBuy Opportunity Follow-up Status",
				filters: {},
			});
			target.innerHTML = buildReportTable(report);
			lastDataRefresh = Date.now();
		} catch (error) {
			target.innerHTML = emptyState(permissionError(error) ? "Access restricted" : "Report unavailable", errorMessage(error));
			if (target.isConnected && !permissionError(error)) {
				showAlert(`Report unavailable. ${errorMessage(error)}`, {
					label: "Retry",
					onClick: () => loadWorkspace(currentWorkspace),
				});
			}
		}
	};

	const buildReportTable = (report) => {
		const columns = report?.columns || [];
		const rows = report?.result || [];
		if (!rows.length) return emptyState("No report rows", "The report ran successfully and returned no visible records for these filters.");
		const availableColumns = columns.filter((column) => column.fieldname);
		const nameColumn = availableColumns.find((column) => column.fieldname === "name");
		const visibleColumns = availableColumns.slice(0, 8);
		if (nameColumn && !visibleColumns.includes(nameColumn)) visibleColumns.splice(visibleColumns.length - 1, 1, nameColumn);
		const body = rows.slice(0, 15).map((row) => `<tr>${visibleColumns.map((column) => {
			const value = row[column.fieldname];
			const formatted = escapeHtml(value ?? "—");
			const recordDoctype = column.options || row.doctype;
			if (column.fieldname === "name" && row.name && recordDoctype) {
				return `<td><button class="table-action record-name-link" type="button" aria-label="View ${escapeHtml(recordDoctype)} ${escapeHtml(row.name)}"
					data-record-doctype="${escapeHtml(recordDoctype)}" data-record-name="${escapeHtml(row.name)}">${formatted}</button></td>`;
			}
			return `<td class="${isNumericColumn(column.fieldname, value) ? "numeric-cell" : ""}">${isStatusField(column.fieldname) ? `<span class="status-pill ${statusClass(value)}">${formatted}</span>` : formatted}</td>`;
		}).join("")}</tr>`).join("");
		const numericHeadings = visibleColumns.map((column) => `<th scope="col" class="${isNumericColumn(column.fieldname, 0) ? "numeric-cell" : ""}">${escapeHtml(column.label || formatLabel(column.fieldname))}</th>`).join("");
		return `<div class="data-table-wrap"><table class="data-table"><thead><tr>${numericHeadings}</tr></thead><tbody>${body}</tbody></table></div>`;
	};

	const dashboardCharts = [
		{ name: "Lead Source", title: "Leads by source", doctype: "Lead", categoryField: "source" },
		{ name: "SmartBuy Opportunities by Status", title: "Opportunities by status", doctype: "Opportunity", categoryField: "status" },
	];

	const renderSavedChartView = async (name) => {
		const chart = dashboardCharts.find((candidate) => candidate.name === name);
		const viewToken = beginView({ type: "chart", name });
		if (!chart) {
			content.innerHTML = emptyState("Chart unavailable in portal", "This saved chart has no supported in-portal drill-down configuration.");
			return;
		}
		content.innerHTML = section(
			chart.title,
			"Saved chart and filters are read through the existing permission-aware Dashboard Chart API.",
			`<div id="saved-chart-results" class="loading-state">Loading chart…</div>`,
			`<a class="portal-link" href="/app/dashboard-chart/${encodeURIComponent(name)}" target="_blank" rel="noopener">Open chart in Desk</a>`,
		);
		const target = content.querySelector("#saved-chart-results");
		const refresh = async () => {
			try {
				if (!await hasPermission("Dashboard Chart", "read", name)) throw permissionDenied();
				const chartDoc = await call("frappe.client.get", { doctype: "Dashboard Chart", name });
				if (!isCurrentView(viewToken)) return;
				const result = await call("frappe.desk.doctype.dashboard_chart.dashboard_chart.get", { chart_name: name, refresh: 1 });
				if (!isCurrentView(viewToken)) return;
				const filters = chartDoc.filters_json ? JSON.parse(chartDoc.filters_json) : [];
				target.innerHTML = renderChart(result, chart, filters);
				lastDataRefresh = Date.now();
			} catch (error) {
				if (isCurrentView(viewToken)) {
					target.innerHTML = emptyState(permissionError(error) ? "Access restricted" : "Chart unavailable", errorMessage(error));
					if (!permissionError(error)) {
						showAlert(`Chart unavailable. ${errorMessage(error)}`, {
							label: "Retry",
							onClick: refresh,
						});
					}
				}
			}
		};
		currentView = { type: "chart", name, refresh, sequence: viewToken };
		await refresh();
	};

	const renderChart = (config, chart, baseFilters = []) => {
		const labels = config?.labels || [];
		const values = config?.datasets?.[0]?.values || [];
		if (!labels.length || !values.length) {
			return emptyState("No chart data", "The saved chart ran successfully and returned no visible categories.");
		}
		const maxValue = Math.max(...values.map((value) => Number(value) || 0), 1);
		const rows = labels.map((label, index) => {
			const value = Number(values[index]) || 0;
			const width = Math.max(0, Math.min(100, (value / maxValue) * 100));
			return `<tr>
				<td>${escapeHtml(label || "Not specified")}</td>
				<td><button type="button" class="chart-drilldown" data-chart-doctype="${escapeHtml(chart.doctype)}"
					data-chart-field="${escapeHtml(chart.categoryField)}" data-chart-value="${escapeHtml(label || "")}"
					data-chart-filters="${escapeHtml(JSON.stringify(baseFilters))}" aria-label="Open ${escapeHtml(value)} ${escapeHtml(label || "unspecified")} records">${escapeHtml(value)}</button></td>
				<td><span class="chart-bar-track" role="img" aria-label="${escapeHtml(value)} of ${escapeHtml(maxValue)}">
					<span class="chart-bar" style="width:${width}%"></span>
				</span></td>
			</tr>`;
		}).join("");
		return `<div class="data-table-wrap"><table class="data-table">
			<thead><tr><th scope="col">Category</th><th scope="col">Records</th><th scope="col">Relative volume</th></tr></thead>
			<tbody>${rows}</tbody>
		</table></div>`;
	};

	const renderDashboardCharts = async (sequence) => {
		for (const chart of dashboardCharts) {
			if (!isCurrentView(sequence)) return;
			const sectionId = `chart-${slugify(chart.name)}`;
			try {
				if (!await hasPermission("Dashboard Chart", "read", chart.name)
					|| !await canSearchDoctype(chart.doctype)) continue;
				content.insertAdjacentHTML("beforeend", section(
					chart.title,
					"Read from the saved Dashboard Chart using the signed-in user’s chart and document permissions.",
					`<div id="${sectionId}" class="loading-state">Loading saved chart…</div>`,
				));
				const target = content.querySelector(`#${sectionId}`);
				const chartDoc = await call("frappe.client.get", { doctype: "Dashboard Chart", name: chart.name });
				if (!isCurrentView(sequence)) return;
				const result = await call("frappe.desk.doctype.dashboard_chart.dashboard_chart.get", {
					chart_name: chart.name,
					refresh: 1,
				});
				if (!isCurrentView(sequence)) return;
				const baseFilters = chartDoc.filters_json ? JSON.parse(chartDoc.filters_json) : [];
				target.innerHTML = renderChart(result, chart, baseFilters);
			} catch (error) {
				const target = content.querySelector(`#${sectionId}`);
				if (permissionError(error)) {
					target?.closest(".section-card")?.remove();
					continue;
				}
				if (!target) {
					showAlert(`Chart access could not be checked. ${errorMessage(error)}`);
					continue;
				}
				if (isCurrentView(sequence)) {
					target.innerHTML = emptyState("Chart unavailable", errorMessage(error));
					showAlert(`Chart unavailable. ${errorMessage(error)}`, {
						label: "Retry",
						onClick: () => loadWorkspace(currentWorkspace),
					});
				}
			}
		}
	};

	const renderProfile = async () => {
		const sequence = beginView({ type: "profile" });
		content.innerHTML = section("My Profile", "Your signed-in Frappe account.", `<p class="empty-state">Loading your profile…</p>`);
		try {
			const doc = await call("frappe.client.get", { doctype: "User", name: userName });
			if (!isCurrentView(sequence)) return;
			const canWrite = await hasPermission("User", "write", userName);
			if (!isCurrentView(sequence)) return;
			const readOnlyFields = [
				["full_name", "Full name"],
				["email", "Email"],
				["phone", "Phone"],
				["mobile_no", "Mobile"],
				["language", "Language"],
				["time_zone", "Time zone"],
			];
			const readOnlyHtml = readOnlyFields.map(([field, label]) => `
				<label class="portal-field"><span>${escapeHtml(label)}</span>
					<input value="${escapeHtml(doc[field] || "")}" readonly>
				</label>`).join("");
			const profileFields = [
				["location", "Location"],
				["interest", "Interests"],
				["bio", "Bio"],
			];
			const profileHtml = profileFields.map(([field, label]) => `
				<label class="portal-field"><span>${escapeHtml(label)}</span>
					${field === "bio"
						? `<textarea name="${field}" ${canWrite ? "" : "readonly"}>${escapeHtml(doc[field] || "")}</textarea>`
						: `<input name="${field}" value="${escapeHtml(doc[field] || "")}" ${canWrite ? "" : "readonly"}>`}
				</label>`).join("");
			content.innerHTML = section("My Profile", "Only location, interests, and bio are submitted through Frappe’s signed-in profile API.", `
				<form id="portal-profile-form">
					<div class="portal-form-grid">${readOnlyHtml}${profileHtml}</div>
					<div class="form-feedback" id="profile-feedback" role="status" aria-live="polite"></div>
					<div class="form-actions">
						<button class="button button-primary" type="submit" ${canWrite ? "" : "hidden"}>Save profile</button>
						<button class="button button-light" type="button" data-return-workspace="${escapeHtml(currentWorkspace)}">Back</button>
					</div>
				</form>`);
			lastDataRefresh = Date.now();
			content.querySelector("#portal-profile-form").addEventListener("submit", async (event) => {
				event.preventDefault();
				const form = event.currentTarget;
				const feedback = form.querySelector("#profile-feedback");
				const submit = form.querySelector('[type="submit"]');
				submit.disabled = true;
				feedback.textContent = "Saving…";
				try {
					if (!await hasPermission("User", "write", userName)) throw permissionDenied();
					const profileInfo = Object.fromEntries(profileFields.map(([field]) => [field, form.elements[field].value]));
					await call("frappe.desk.page.user_profile.user_profile.update_profile_info", {
						profile_info: profileInfo,
					});
					await renderProfile();
				} catch (error) {
					feedback.textContent = errorMessage(error);
					submit.disabled = false;
				}
			});
		} catch (error) {
			if (isCurrentView(sequence)) content.innerHTML = emptyState("Profile unavailable", errorMessage(error));
		}
	};

	const renderSearchResult = async (result) => {
		searchResults.hidden = true;
		searchInput.setAttribute("aria-expanded", "false");
		searchInput.value = "";
		if (result.kind === "create") return renderDocumentEditor(result.doctype);
		if (result.kind === "report") return renderReportView(result.name);
		if (result.kind === "doctype") return renderRecordsView(result.name);
		if (result.kind === "setting") return renderRecordView(result.doctype, result.name);
		return renderRecordView(result.doctype, result.name);
	};

	const setupGlobalSearch = () => {
		let searchSequence = 0;
		let currentResults = [];
		const closeResults = () => {
			clearTimeout(searchInput.searchTimer);
			searchSequence++;
			searchResults.replaceChildren();
			searchResults.hidden = true;
			searchInput.setAttribute("aria-expanded", "false");
			currentResults = [];
		};
		const selectResult = (result) => {
			if (!result) return;
			closeResults();
			return renderSearchResult(result);
		};
		const renderResults = (results) => {
			currentResults = results;
			searchResults.innerHTML = results.length
				? results.map((result, index) => `
					<button type="button" role="option" aria-selected="false" tabindex="${index ? "-1" : "0"}"
						data-search-index="${index}">
						<span class="search-result-label">${escapeHtml(result.label)}</span>
						<span class="search-result-meta">${escapeHtml(result.kindLabel)} · ${escapeHtml(result.doctype || "Report")}</span>
					</button>`).join("")
				: `<p class="search-empty" role="status">No permitted results found.</p>`;
			searchResults.hidden = false;
			searchInput.setAttribute("aria-expanded", "true");
		};
		const runSearch = async () => {
			const query = searchInput.value.trim();
			const sequence = ++searchSequence;
			if (query.length < 2) return closeResults();
			searchResults.innerHTML = `<p class="search-empty" role="status">Searching…</p>`;
			searchResults.hidden = false;
			searchInput.setAttribute("aria-expanded", "true");
			const canSearchAdministration = isAdministrator || roles.has("System Manager");
			const types = [...new Set([...Object.keys(recordDefinitions), "Report", "DocType", ...(canSearchAdministration ? ["User", "Role", "Workflow", "Number Card", "Dashboard Chart"] : [])])];
			let requestFailures = 0;
			const groups = await Promise.all(types.map(async (doctype) => {
				try {
					if (doctype !== "Report" && doctype !== "DocType" && !await canSearchDoctype(doctype)) return [];
					const rows = await call("frappe.desk.search.search_link", {
						doctype,
						txt: query,
						page_length: 3,
					});
					const list = Array.isArray(rows) ? rows : [];
					if (doctype === "Report") {
						const checked = await Promise.all(list.map(async (row) => {
							try {
								await call("frappe.desk.query_report.get_script", { report_name: row.value });
								return {
									kind: "report",
									kindLabel: "Report",
									doctype,
									name: row.value,
									label: row.label || row.value,
								};
							} catch {
								return null;
							}
						}));
						return checked.filter(Boolean);
					}
					if (doctype === "DocType") {
						const checked = await Promise.all(list.map(async (row) => {
							if (!await canSearchDoctype(row.value)) return null;
							return {
								kind: "doctype",
								kindLabel: "Document type",
								doctype,
								name: row.value,
								label: row.label || row.value,
							};
						}));
						return checked.filter(Boolean);
					}
					return list.map((row) => ({
						kind: "record",
						kindLabel: "Record",
						doctype,
						name: row.value,
						label: row.label || row.value,
					}));
				} catch {
					requestFailures += 1;
					return [];
				}
			}));
			if (sequence !== searchSequence) return;
			const settingResults = await Promise.all(["System Settings", "Website Settings", "Global Defaults"]
				.filter((name) => name.toLowerCase().includes(query.toLowerCase()))
				.map(async (name) => {
					try {
						return await hasPermission(name, "read", name)
							? { kind: "setting", kindLabel: "Setting", doctype: name, name, label: name }
							: null;
					} catch {
						return null;
					}
				}));
			const createResults = await Promise.all(searchableCreateActions
				.filter((action) => action.label.toLowerCase().includes(query.toLowerCase())
					|| action.doctype.toLowerCase().includes(query.toLowerCase()))
				.map(async (action) => {
					try {
						return await hasPermission(action.doctype, "create")
							? {
								kind: "create",
								kindLabel: "Create",
								doctype: action.doctype,
								name: action.doctype,
								label: action.label,
							}
							: null;
					} catch {
						return null;
					}
				}));
			if (sequence !== searchSequence || searchInput.value.trim() !== query) return;
			const results = [...createResults, ...groups.flat(), ...settingResults].filter(Boolean).slice(0, 10);
			if (!results.length && requestFailures === types.length) {
				searchResults.innerHTML = `<p class="search-empty" role="status">Search is temporarily unavailable. Try again.</p>`;
				return;
			}
			renderResults(results);
		};

		searchInput.addEventListener("input", () => {
			closeResults();
			searchInput.searchTimer = setTimeout(runSearch, 220);
		});
		searchInput.addEventListener("keydown", (event) => {
			const options = [...searchResults.querySelectorAll('[role="option"]')];
			if (event.key === "Escape") return closeResults();
			if (event.key === "ArrowDown" && options.length) {
				event.preventDefault();
				options.forEach((option, index) => {
					option.tabIndex = index === 0 ? 0 : -1;
					option.setAttribute("aria-selected", String(index === 0));
				});
				options[0].focus();
			} else if (event.key === "ArrowUp" && options.length) {
				event.preventDefault();
				const lastIndex = options.length - 1;
				options.forEach((option, index) => {
					option.tabIndex = index === lastIndex ? 0 : -1;
					option.setAttribute("aria-selected", String(index === lastIndex));
				});
				options[lastIndex].focus();
			} else if (event.key === "Enter" && currentResults[0]) {
				event.preventDefault();
				selectResult(currentResults[0]);
			}
		});
		searchResults.addEventListener("keydown", (event) => {
			const options = [...searchResults.querySelectorAll('[role="option"]')];
			const active = options.indexOf(document.activeElement);
			if (!options.length) return;
			if (event.key === "ArrowDown" || event.key === "ArrowUp") {
				event.preventDefault();
				const direction = event.key === "ArrowDown" ? 1 : -1;
				const nextIndex = (active + direction + options.length) % options.length;
				options.forEach((option, index) => {
					option.tabIndex = index === nextIndex ? 0 : -1;
					option.setAttribute("aria-selected", String(index === nextIndex));
				});
				options[nextIndex].focus();
			} else if (event.key === "Escape") {
				closeResults();
				searchInput.focus();
			}
		});
		searchResults.addEventListener("click", (event) => {
			const option = event.target.closest("[data-search-index]");
			if (option) selectResult(currentResults[Number(option.dataset.searchIndex)]);
		});
		document.addEventListener("click", (event) => {
			if (!globalTools.contains(event.target)) closeResults();
		});
	};

	const renderCommissionReport = async () => {
		try {
			await call("frappe.desk.query_report.get_script", {
				report_name: "SmartBuy Monthly Sales Commission",
			});
		} catch (error) {
			if (!permissionError(error)) showAlert(`Commission report is unavailable. ${errorMessage(error)}`);
			return;
		}
		const monthDate = new Date().toISOString().slice(0, 10);
		const sectionId = "commission-report-content";
		content.insertAdjacentHTML("beforeend", section(
			"Monthly sales commission",
			"Uses submitted Sales Invoices, Sales Team allocation, returns, and the saved SmartBuy commission report.",
			`<div class="report-controls">
				<label for="commission-company">Company</label><select id="commission-company" required><option value="">Loading companies…</option></select>
				<label for="commission-month">Month</label><input id="commission-month" type="date" value="${monthDate}">
				<span id="${sectionId}" class="loading-state">Loading report…</span>
			</div>`,
			`<a class="portal-link" href="/app/query-report/SmartBuy%20Monthly%20Sales%20Commission">Open report in Desk</a>`,
		));
		const target = content.querySelector(`#${sectionId}`);
		const companyInput = content.querySelector("#commission-company");
		const monthInput = content.querySelector("#commission-month");
		let reportSequence = 0;
		const load = async (company) => {
			const sequence = ++reportSequence;
			const monthDate = monthInput.value;
			target.textContent = "Loading report…";
			try {
				if (!company) throw new Error("Choose a company to run the saved report.");
				const report = await call("frappe.desk.query_report.run", {
					report_name: "SmartBuy Monthly Sales Commission",
					filters: { company, month_date: monthDate },
				});
				if (sequence === reportSequence && target.isConnected) {
					target.innerHTML = buildReportTable(report);
					lastDataRefresh = Date.now();
				}
			} catch (error) {
				if (sequence === reportSequence && target.isConnected) {
					target.innerHTML = emptyState(permissionError(error) ? "Access restricted" : "Report unavailable", errorMessage(error));
					if (!permissionError(error)) {
						showAlert(`Commission report unavailable. ${errorMessage(error)}`, {
							label: "Retry",
							onClick: () => load(companyInput.value),
						});
					}
				}
			}
		};
		try {
			const companies = await call("frappe.client.get_list", {
				doctype: "Company",
				fields: ["name"],
				order_by: "name asc",
				limit_page_length: 100,
			});
			const defaultCompany = frappe.boot?.sysdefaults?.company || "";
			companyInput.innerHTML = `<option value="">Choose a company</option>${(companies || []).map((company) =>
				`<option value="${escapeHtml(company.name)}">${escapeHtml(company.name)}</option>`).join("")}`;
			if (companies?.some((company) => company.name === defaultCompany)) companyInput.value = defaultCompany;
			else if (companies?.length === 1) companyInput.value = companies[0].name;
			companyInput.addEventListener("change", () => load(companyInput.value));
			monthInput.addEventListener("change", () => load(companyInput.value));
			if (companyInput.value) await load(companyInput.value);
			else target.innerHTML = emptyState("Choose a company", "The report requires a company and month.");
		} catch (error) {
			target.innerHTML = emptyState(permissionError(error) ? "Access restricted" : "Company list unavailable", errorMessage(error));
			if (target.isConnected && !permissionError(error)) {
				showAlert(`Company list unavailable. ${errorMessage(error)}`, {
					label: "Retry",
					onClick: () => loadWorkspace(currentWorkspace),
				});
			}
		}
	};

	const renderOverview = async (sequence) => {
		content.innerHTML = section(
			"Configured SmartBuy metrics",
			"Each value comes from the matching saved Number Card. A successful zero is shown as 0; access and load errors stay explicit.",
			`<div id="metric-card-content" class="loading-state">Loading saved metrics…</div>`,
		);
		await renderMetricCards(content.querySelector("#metric-card-content"));
		if (!isCurrentView(sequence)) return;
		if (["Sales User", "Sales Manager", "Management"].some((role) => roles.has(role)) || isAdministrator) {
			await renderFollowupReport();
			if (!isCurrentView(sequence)) return;
		}
		await renderDashboardCharts(sequence);
		if (!isCurrentView(sequence)) return;
		await renderCommissionReport();
	};

	const renderWorkspace = async (workspace, sequence) => {
		const page = pageDefinitions[workspace];
		if (!page) return renderOverview(sequence);
		if (workspace === "management") {
			await renderOverview(sequence);
			return;
		}
		content.innerHTML = "";
		if (workspace === "crm") await renderMetricCardsForWorkspace("crm");
		if (!isCurrentView(sequence)) return;
		if (workspace === "selling") await renderMetricCardsForWorkspace("selling");
		if (!isCurrentView(sequence)) return;
		if (workspace === "buying") await renderMetricCardsForWorkspace("buying");
		if (!isCurrentView(sequence)) return;
		if (["crm", "selling", "buying"].includes(workspace)) await renderQuickActions(workspace, sequence);
		if (!isCurrentView(sequence)) return;
		if (workspace === "admin") await renderAdminSettings(page.settings, sequence);
		if (!isCurrentView(sequence)) return;
		if (workspace === "selling") await renderAnalyticsEntry("Sales Analytics", "Sales Analytics by Customer Group", sequence);
		if (!isCurrentView(sequence)) return;
		if (workspace === "buying") await renderAnalyticsEntry("Purchase Analytics", "Purchase Analytics by Supplier", sequence);
		if (!isCurrentView(sequence)) return;
		await Promise.all(page.doctypes.map((doctype) => renderRecordsSection(doctype, { sequence })));
		if (!isCurrentView(sequence)) return;
		if (workspace === "crm") await renderFollowupReport();
		if (!isCurrentView(sequence)) return;
		if (workspace === "crm") await renderDashboardCharts(sequence);
		if (!isCurrentView(sequence)) return;
		if (workspace === "selling") await renderCommissionReport();
	};

	const renderMetricCardsForWorkspace = async (workspace) => {
		const targetId = `${workspace}-metric-cards`;
		content.insertAdjacentHTML("beforeend", section(
			"SmartBuy metrics",
			"Values use saved Number Card filters and signed-in user permissions.",
			`<div id="${targetId}" class="loading-state">Loading metrics…</div>`,
		));
		await renderMetricCards(content.querySelector(`#${targetId}`), workspace);
	};

	let currentWorkspace = "overview";

	const loadWorkspace = (workspace) => {
		const sequence = beginView({ type: "workspace", workspace });
		requestedWorkspace = { workspace, sequence };
		currentWorkspace = workspace;
		if (workspaceLoadPromise) return workspaceLoadPromise;
		workspaceLoadPromise = (async () => {
			while (requestedWorkspace) {
				const request = requestedWorkspace;
				requestedWorkspace = null;
				if (!isCurrentView(request.sequence)) continue;
				const nextWorkspace = request.workspace;
				currentWorkspace = nextWorkspace;
				showAlert("");
				const page = pageDefinitions[nextWorkspace];
				document.querySelector("#workspace-title").textContent = page?.title || "Overview";
				document.querySelector("#workspace-description").textContent = page?.description || "Your permitted work, connected to live ERPNext records.";
				nav.querySelectorAll("button").forEach((button) => {
					button.setAttribute("aria-current", button.dataset.workspace === nextWorkspace ? "page" : "false");
				});
				content.innerHTML = `<div class="empty-state"><strong>Loading workspace</strong>Reading live data with your current ERPNext permissions…</div>`;
				try {
					if (nextWorkspace === "overview" || nextWorkspace === "management") await renderOverview(request.sequence);
					else await renderWorkspace(nextWorkspace, request.sequence);
					if (isCurrentView(request.sequence)) lastDataRefresh = Date.now();
				} catch (error) {
					if (isCurrentView(request.sequence)) content.innerHTML = emptyState("Workspace unavailable", errorMessage(error));
				}
			}
		})().finally(() => {
			workspaceLoadPromise = null;
			if (requestedWorkspace) {
				const pendingWorkspace = requestedWorkspace.workspace;
				loadWorkspace(pendingWorkspace);
			}
		});
		return workspaceLoadPromise;
	};

	const restorePortalRoute = (entry) => {
		const route = entry?.user === userName && entry.route;
		const workspace = workspaces.find((item) => item.id === route?.workspace && hasWorkspace(item));
		if (!workspace) {
			history.replaceState(null, "");
			return loadWorkspace("overview");
		}
		currentWorkspace = workspace.id;
		nav.querySelectorAll("[data-workspace]").forEach((button) => {
			button.setAttribute("aria-current", button.dataset.workspace === workspace.id ? "page" : "false");
		});
		document.querySelector("#workspace-title").textContent = pageDefinitions[workspace.id]?.title || "Overview";
		document.querySelector("#workspace-description").textContent = pageDefinitions[workspace.id]?.description || "";
		switch (route.type) {
			case "workspace": return loadWorkspace(workspace.id);
			case "records": return renderRecordsView(route.doctype, route.filters || {});
			case "record": return renderRecordView(route.doctype, route.name);
			case "doctype": return renderDocTypeView(route.doctype);
			case "discussion": return renderDiscussionForm(route.doctype, route.name);
			case "report": return renderReportView(route.reportName, route.filters || {});
			case "chart": return renderSavedChartView(route.name);
			case "profile": return renderProfile();
			case "cardRows": return openCardDrilldown({ dataset: { cardName: route.cardName } });
			case "chartRows": return openChartDrilldown({ dataset: {
				chartDoctype: route.doctype, chartField: route.field, chartValue: route.value, chartFilters: route.filters,
			} });
			case "editor": {
				const draft = editorDrafts.get(route.draftKey);
				if (route.draftKey && !draft) {
					history.replaceState(null, "");
					return renderRecordsView(route.doctype);
				}
				return renderDocumentEditor(route.doctype, route.name, draft, route.draftKey);
			}
			default: return loadWorkspace(workspace.id);
		}
	};

	const captureWorkspaceControls = () => [...content.querySelectorAll("input, select, textarea")].map((control) => ({
		type: control.type,
		value: control.value,
		checked: control.checked,
	}));

	const restoreWorkspaceControls = (snapshot) => {
		const controls = [...content.querySelectorAll("input, select, textarea")];
		snapshot.forEach((saved, index) => {
			const control = controls[index];
			if (!control || control.type !== saved.type) return;
			if (control.type === "checkbox") control.checked = saved.checked;
			else control.value = saved.value;
			control.dispatchEvent(new Event("change", { bubbles: true }));
		});
	};

	const refreshStaleView = async () => {
		if (!authenticated || document.hidden || Date.now() - lastDataRefresh < 60_000 || focusRefreshPromise) return;
		const view = currentView;
		const scrollPosition = window.scrollY;
		focusRefreshPromise = (async () => {
			if (view.type === "workspace") {
				const controls = captureWorkspaceControls();
				await loadWorkspace(view.workspace);
				if (currentView.type !== "workspace" || currentView.workspace !== view.workspace) return;
				restoreWorkspaceControls(controls);
				window.scrollTo(0, scrollPosition);
				lastDataRefresh = Date.now();
				return;
			}
			if (["record", "doctype", "report", "drilldown", "chart"].includes(view.type) && typeof view.refresh === "function") {
				await view.refresh();
				if (currentView.type === "report" || currentView.type === "drilldown" || currentView.type === "chart") lastDataRefresh = Date.now();
			}
		})().finally(() => {
			focusRefreshPromise = null;
		});
		await focusRefreshPromise;
	};

	const initAuthenticated = async () => {
		publicHome.hidden = true;
		authenticatedHome.hidden = false;
		globalTools.hidden = false;
		loginLink.hidden = true;
		userLabel.hidden = false;
		const displayName = user.full_name || userName;
		userLabel.textContent = displayName;
		avatar.textContent = (displayName || "S").trim().charAt(0).toUpperCase();

		const renderWorkspaceNav = () => {
			const available = workspaces.filter(hasWorkspace);
			const groups = [
				{ label: "Overview", ids: ["overview"] },
				{ label: "Sales & customer", ids: ["crm", "selling"] },
				{ label: "Buying", ids: ["buying"] },
				{ label: "Insights & administration", ids: ["management", "admin"] },
			];
			nav.innerHTML = groups.map((group) => {
				const items = available.filter((workspace) => group.ids.includes(workspace.id));
				if (!items.length) return "";
				return `<div class="workspace-nav-group">
					<p class="sidebar-label">${escapeHtml(group.label)}</p>
					${items.map((workspace) => `
						<button type="button" data-workspace="${escapeHtml(workspace.id)}">
							<span class="nav-icon" aria-hidden="true">${escapeHtml(workspace.icon)}</span>${escapeHtml(workspace.label)}
						</button>`).join("")}
				</div>`;
			}).join("");
		};

		const fetchRoles = async () => {
			roles.clear();
			isAdministrator = false;
			renderWorkspaceNav();
			if (!userName || userName === "Guest") throw new Error("Your signed-in user could not be identified.");
			const assignedRoles = await call("frappe.core.doctype.user.user.get_roles", { uid: userName });
			if (!Array.isArray(assignedRoles)) throw new Error("The server returned an invalid role list.");
			roles.clear();
			assignedRoles.forEach((role) => roles.add(role));
			isAdministrator = userName === "Administrator";
			renderWorkspaceNav();
		};

		const roleLoadMessage = (error) =>
			`Workspace access could not be loaded. ${errorMessage(error)}`;
		const retryRoleLoad = async (button) => {
			if (button) {
				button.disabled = true;
				button.textContent = "Retrying…";
			}
			try {
				await fetchRoles();
				showAlert("");
				await loadWorkspace(currentWorkspace);
			} catch (error) {
				roles.clear();
				isAdministrator = false;
				renderWorkspaceNav();
				await loadWorkspace("overview");
				showAlert(roleLoadMessage(error), {
					label: "Retry",
					onClick: (event) => retryRoleLoad(event.currentTarget),
				});
			}
		};

		let roleLoadError = "";
		try {
			await fetchRoles();
		} catch (error) {
			roleLoadError = roleLoadMessage(error);
		}
		renderWorkspaceNav();

		nav.addEventListener("click", (event) => {
			const button = event.target.closest("[data-workspace]");
			if (!button) return;
			loadWorkspace(button.dataset.workspace);
			sidebar.classList.remove("open");
			menuToggle.setAttribute("aria-expanded", "false");
		});

		content.addEventListener("click", async (event) => {
			const portalAction = event.target.closest("[data-portal-doctype]");
			if (portalAction) {
				await renderDocumentEditor(portalAction.dataset.portalDoctype);
				return;
			}
			const singleton = event.target.closest("[data-singleton-doctype]");
			if (singleton) return renderRecordView(singleton.dataset.singletonDoctype, singleton.dataset.singletonDoctype);
			const editButton = event.target.closest("[data-edit-doctype]");
			if (editButton) return renderDocumentEditor(editButton.dataset.editDoctype, editButton.dataset.editName);
			const mapButton = event.target.closest("[data-map-method]");
			if (mapButton) return mapRecord(mapButton);
			const commentButton = event.target.closest("[data-add-comment-doctype]");
			if (commentButton) return renderDiscussionForm(commentButton.dataset.addCommentDoctype, commentButton.dataset.addCommentName);
			const cancelDiscussion = event.target.closest("[data-cancel-discussion-doctype]");
			if (cancelDiscussion) {
				const { cancelDiscussionDoctype: doctype, cancelDiscussionName: name } = cancelDiscussion.dataset;
				replaceRoute({
					type: "record",
					doctype,
					name,
					returnRoute: history.state?.smartbuy?.route?.returnRoute,
				});
				return renderRecordView(doctype, name);
			}
			const eventButton = event.target.closest("[data-add-event-doctype]");
			if (eventButton) return renderMeetingForm(eventButton.dataset.addEventDoctype, eventButton.dataset.addEventName);
			const submitButton = event.target.closest("[data-submit-doctype]");
			if (submitButton) return submitDocument(submitButton);
			const workflowAction = event.target.closest("[data-workflow-action]");
			if (workflowAction) return applyWorkflowAction(workflowAction);
			const workflowButton = event.target.closest("[data-workflow-doctype]");
			if (workflowButton) return renderWorkflowActions(workflowButton);
			const cardButton = event.target.closest("[data-card-index]");
			if (cardButton) return openCardDrilldown(cardButton);
			const metricButton = event.target.closest("[data-card-name]");
			if (metricButton) return openCardDrilldown(metricButton);
			const reportButton = event.target.closest("[data-open-report]");
			if (reportButton) return renderReportView(reportButton.dataset.openReport);
			const chartButton = event.target.closest("[data-open-chart]");
			if (chartButton) return renderSavedChartView(chartButton.dataset.openChart);
			const chartDrilldownButton = event.target.closest("[data-chart-doctype]");
			if (chartDrilldownButton) return openChartDrilldown(chartDrilldownButton);
			const recordBack = event.target.closest("[data-record-back]");
			if (recordBack) {
				const returnRoute = history.state?.smartbuy?.route?.returnRoute;
				if (returnRoute) {
					replaceRoute(returnRoute);
					return restorePortalRoute({ user: userName, route: returnRoute });
				}
				loadWorkspace(recordBack.dataset.returnWorkspace);
				return;
			}
			const returnButton = event.target.closest("[data-return-workspace]");
			if (returnButton) return loadWorkspace(returnButton.dataset.returnWorkspace);
			const recordLink = event.target.closest("[data-record-doctype][data-record-name]");
			if (recordLink) return renderRecordView(recordLink.dataset.recordDoctype, recordLink.dataset.recordName);
		});

		profileButton.addEventListener("click", () => {
			const open = profileMenu.hidden;
			profileMenu.hidden = !open;
			profileButton.setAttribute("aria-expanded", String(open));
		});
		profileMenu.addEventListener("click", async (event) => {
			if (event.target.closest('[data-profile-action="profile"]')) {
				profileMenu.hidden = true;
				profileButton.setAttribute("aria-expanded", "false");
				await renderProfile();
			}
			if (event.target.closest("#portal-sign-out")) {
				const button = event.target.closest("#portal-sign-out");
				button.disabled = true;
				try {
					await call("logout");
					location.replace("/smartbuy");
				} catch (error) {
					button.disabled = false;
					showAlert(`Sign out failed. ${errorMessage(error)}`);
				}
			}
		});
		document.addEventListener("click", (event) => {
			if (!profileButton.contains(event.target) && !profileMenu.contains(event.target)) {
				profileMenu.hidden = true;
				profileButton.setAttribute("aria-expanded", "false");
			}
			if (sidebar.classList.contains("open")
				&& !sidebar.contains(event.target)
				&& !menuToggle.contains(event.target)) {
				sidebar.classList.remove("open");
				menuToggle.setAttribute("aria-expanded", "false");
			}
		});
		document.addEventListener("keydown", (event) => {
			if (event.key === "Escape" && !profileMenu.hidden) {
				profileMenu.hidden = true;
				profileButton.setAttribute("aria-expanded", "false");
				profileButton.focus();
			}
			if (event.key === "Escape" && sidebar.classList.contains("open")) {
				sidebar.classList.remove("open");
				menuToggle.setAttribute("aria-expanded", "false");
				menuToggle.focus();
			}
		});

		menuToggle.addEventListener("click", () => {
			const open = sidebar.classList.toggle("open");
			menuToggle.setAttribute("aria-expanded", String(open));
		});
		document.addEventListener("visibilitychange", () => {
			if (!document.hidden) refreshStaleView();
		});
		window.addEventListener("focus", refreshStaleView);
		setupGlobalSearch();
		window.addEventListener("popstate", (event) => {
			restorePortalRoute(event.state?.smartbuy);
		});
		window.addEventListener("pageshow", (event) => {
			if (event.persisted) location.reload();
		});
		await restorePortalRoute(history.state?.smartbuy);
		if (roleLoadError) {
			showAlert(roleLoadError, {
				label: "Retry",
				onClick: (event) => retryRoleLoad(event.currentTarget),
			});
		}
	};

	if (authenticated) initAuthenticated();
	else {
		publicHome.hidden = false;
		authenticatedHome.hidden = true;
	}
})();
