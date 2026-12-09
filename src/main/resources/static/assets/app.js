(() => {
    const API = "/api";
    const TOKEN_KEY = "tickethub.jwt";
    const USER_KEY = "tickethub.user";
    const state = {
        token: localStorage.getItem(TOKEN_KEY),
        user: readStoredUser(),
        events: [],
        reservations: [],
        users: [],
        registering: false
    };

    const $ = (selector) => document.querySelector(selector);
    const authView = $("#auth-view");
    const appView = $("#app-view");
    const authForm = $("#auth-form");
    const authMessage = $("#auth-message");
    const eventDialog = $("#event-dialog");
    const bookingDialog = $("#booking-dialog");
    const reservationDialog = $("#reservation-dialog");
    const userDialog = $("#user-dialog");

    function readStoredUser() {
        try {
            return JSON.parse(localStorage.getItem(USER_KEY) || "null");
        } catch {
            return null;
        }
    }

    async function request(path, options = {}) {
        const headers = new Headers(options.headers || {});
        if (state.token) headers.set("Authorization", `Bearer ${state.token}`);
        if (options.body) headers.set("Content-Type", "application/json");
        const response = await fetch(`${API}${path}`, { ...options, headers });
        if (response.status === 401 && state.token) {
            logout();
            throw new Error("Your session has expired. Please sign in again.");
        }
        if (!response.ok) {
            let message = `Request failed (${response.status})`;
            try {
                const body = await response.json();
                message = body.message || body.error || message;
            } catch {
                // Keep the HTTP status message when the server does not return JSON.
            }
            throw new Error(message);
        }
        if (response.status === 204) return null;
        return response.json();
    }

    function setMessage(element, message = "", kind = "") {
        element.textContent = message;
        element.className = kind ? `notice ${kind}` : "notice";
    }

    function saveSession(data) {
        state.token = data.token;
        state.user = { username: data.username, fullName: data.fullName, role: data.role };
        localStorage.setItem(TOKEN_KEY, state.token);
        localStorage.setItem(USER_KEY, JSON.stringify(state.user));
    }

    function logout() {
        state.token = null;
        state.user = null;
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        showAuth();
    }

    function showAuth(message = "") {
        authView.hidden = false;
        appView.hidden = true;
        $("#account").hidden = true;
        authMessage.textContent = message;
    }

    function showApp() {
        if (!state.token || !state.user) {
            showAuth();
            return;
        }
        authView.hidden = true;
        appView.hidden = false;
        const account = $("#account");
        account.hidden = false;
        account.replaceChildren();
        const role = document.createElement("span");
        role.className = "role-pill";
        role.textContent = `${state.user.fullName || state.user.username} · ${state.user.role}`;
        const logoutButton = document.createElement("button");
        logoutButton.type = "button";
        logoutButton.className = "logout-button";
        logoutButton.textContent = "Logout";
        logoutButton.addEventListener("click", logout);
        account.append(role, logoutButton);
        $("#new-event-button").hidden = !["ADMIN", "ORGANIZER"].includes(state.user.role);
        $("#admin-tab").hidden = state.user.role !== "ADMIN";
        showEvents();
        updateJwtView();
        loadEvents();
    }

    function setActiveView(viewName) {
        document.querySelectorAll(".tab").forEach((tab) => {
            tab.classList.toggle("active", tab.dataset.view === viewName);
        });
        document.querySelectorAll(".page-view").forEach((view) => {
            view.hidden = view.id !== `${viewName}-view`;
        });
        if (viewName === "reservations") loadReservations();
        if (viewName === "admin" && state.user.role === "ADMIN") loadAdminData();
    }

    function showEvents() {
        setActiveView("events");
    }

    function parseJwt(token) {
        try {
            const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
            return JSON.parse(decodeURIComponent(Array.from(atob(payload), (character) =>
                `%${character.charCodeAt(0).toString(16).padStart(2, "0")}`).join("")));
        } catch {
            return { error: "Token payload could not be decoded in this browser." };
        }
    }

    function updateJwtView() {
        $("#jwt-token").textContent = state.token || "";
        $("#jwt-payload").textContent = JSON.stringify(parseJwt(state.token || ""), null, 2);
    }

    function formatDate(value) {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString();
    }

    function money(value) {
        return `Rs. ${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }

    function appendText(parent, tag, className, text) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        element.textContent = text;
        parent.append(element);
        return element;
    }

    async function loadEvents() {
        const search = $("#event-search").value.trim();
        const params = new URLSearchParams();
        if (search) params.set("name", search);
        const message = $("#events-message");
        setMessage(message, "Loading events...");
        try {
            state.events = await request(`/events${params.size ? `?${params}` : ""}`);
            renderEvents();
            setMessage(message, state.events.length ? "" : "No events found. Try a different search.");
        } catch (error) {
            setMessage(message, error.message, "error");
        }
    }

    function renderEvents() {
        const list = $("#event-list");
        list.replaceChildren();
        state.events.forEach((event) => {
            const card = document.createElement("article");
            card.className = "event-card";
            const titleRow = document.createElement("div");
            titleRow.className = "card-title-row";
            appendText(titleRow, "h2", "", event.name);
            const badge = appendText(titleRow, "span", "availability", `${event.availableSeats} available`);
            if (event.availableSeats === 0) badge.classList.add("sold-out");
            card.append(titleRow);

            const meta = document.createElement("div");
            meta.className = "event-meta";
            appendText(meta, "div", "", `📍 ${event.venue}`);
            appendText(meta, "div", "", `◷ ${formatDate(event.eventDate)}`);
            appendText(meta, "div", "", `♙ ${event.organizer}`);
            card.append(meta);
            appendText(card, "p", "event-description", event.description || "Event details coming soon.");

            const bookedSeats = event.totalSeats - event.availableSeats;
            const meter = document.createElement("div");
            meter.className = "seat-meter";
            meter.setAttribute("role", "progressbar");
            meter.setAttribute("aria-label", "Seats booked");
            meter.setAttribute("aria-valuemin", "0");
            meter.setAttribute("aria-valuemax", event.totalSeats);
            meter.setAttribute("aria-valuenow", bookedSeats);
            const meterFill = document.createElement("span");
            meterFill.style.width = `${Math.min(100, (bookedSeats / event.totalSeats) * 100)}%`;
            meter.append(meterFill);
            card.append(meter);

            const footer = document.createElement("div");
            footer.className = "card-footer";
            appendText(footer, "span", "", `${bookedSeats}/${event.totalSeats} booked`);
            appendText(footer, "span", "price", money(event.ticketPrice));
            card.append(footer);

            const actions = document.createElement("div");
            actions.className = "card-actions";
            if (state.user.role === "CUSTOMER") {
                const book = appendText(actions, "button", "small-button", "Book");
                book.type = "button";
                book.addEventListener("click", () => openBooking(event));
            }
            if (["ADMIN", "ORGANIZER"].includes(state.user.role)) {
                const edit = appendText(actions, "button", "small-button", "Edit");
                edit.type = "button";
                edit.addEventListener("click", () => openEventForm(event));
            }
            if (state.user.role === "ADMIN") {
                const remove = appendText(actions, "button", "small-button danger", "Delete");
                remove.type = "button";
                remove.addEventListener("click", () => deleteEvent(event));
            }
            if (actions.childElementCount) card.append(actions);
            list.append(card);
        });
    }

    function toLocalDateTime(value) {
        const date = new Date(value);
        const offset = date.getTimezoneOffset();
        return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 16);
    }

    function openEventForm(event = null) {
        const form = $("#event-form");
        form.reset();
        form.elements.id.value = event?.id || "";
        $("#event-dialog-title").textContent = event ? "Edit event" : "New event";
        $("#event-form-message").textContent = "";
        if (event) {
            form.elements.name.value = event.name;
            form.elements.venue.value = event.venue;
            form.elements.eventDate.value = toLocalDateTime(event.eventDate);
            form.elements.totalSeats.value = event.totalSeats;
            form.elements.ticketPrice.value = event.ticketPrice;
            form.elements.description.value = event.description || "";
        } else {
            form.elements.totalSeats.value = 20;
            form.elements.eventDate.value = toLocalDateTime(new Date(Date.now() + 86400000).toISOString());
            form.elements.ticketPrice.value = "0.00";
        }
        eventDialog.showModal();
    }

    async function saveEvent(event) {
        event.preventDefault();
        const form = event.currentTarget;
        const values = new FormData(form);
        const id = values.get("id");
        const payload = {
            name: values.get("name").trim(),
            venue: values.get("venue").trim(),
            eventDate: values.get("eventDate"),
            totalSeats: Number(values.get("totalSeats")),
            ticketPrice: Number(values.get("ticketPrice")),
            description: values.get("description").trim()
        };
        const submit = $("#save-event");
        submit.disabled = true;
        $("#event-form-message").textContent = "";
        try {
            await request(id ? `/events/${encodeURIComponent(id)}` : "/events", {
                method: id ? "PUT" : "POST",
                body: JSON.stringify(payload)
            });
            eventDialog.close();
            await loadEvents();
        } catch (error) {
            $("#event-form-message").textContent = error.message;
        } finally {
            submit.disabled = false;
        }
    }

    async function deleteEvent(event) {
        if (!window.confirm(`Delete "${event.name}"?`)) return;
        try {
            await request(`/events/${encodeURIComponent(event.id)}`, { method: "DELETE" });
            await loadEvents();
        } catch (error) {
            setMessage($("#events-message"), error.message, "error");
        }
    }

    function openBooking(event) {
        const form = $("#booking-form");
        form.reset();
        form.elements.eventId.value = event.id;
        $("#booking-title").textContent = `Book ${event.name}`;
        $("#booking-message").textContent = "";
        form.elements.seats.max = 10;
        bookingDialog.showModal();
    }

    async function bookTickets(event) {
        event.preventDefault();
        const form = event.currentTarget;
        const values = new FormData(form);
        try {
            await request("/reservations", {
                method: "POST",
                body: JSON.stringify({ eventId: values.get("eventId"), seats: Number(values.get("seats")) })
            });
            bookingDialog.close();
            await loadEvents();
            setMessage($("#events-message"), "Reservation confirmed.", "success");
        } catch (error) {
            $("#booking-message").textContent = error.message;
        }
    }

    async function loadReservations() {
        const message = $("#reservations-message");
        setMessage(message, "Loading reservations...");
        try {
            const path = state.user.role === "CUSTOMER" ? "/reservations/my" : "/reservations";
            state.reservations = await request(path);
            renderReservations();
            setMessage(message, state.reservations.length ? "" : "No reservations found.");
        } catch (error) {
            setMessage(message, error.message, "error");
        }
    }

    function renderReservations() {
        const list = $("#reservation-list");
        list.replaceChildren();
        state.reservations.forEach((reservation) => {
            const card = document.createElement("article");
            card.className = "reservation-card";
            const event = state.events.find((item) => item.id === reservation.eventId);
            appendText(card, "h2", "", event?.name || "Ticket reservation");
            const status = appendText(card, "span", "reservation-status", reservation.status);
            if (reservation.status !== "CONFIRMED") status.classList.add("sold-out");
            appendText(card, "p", "", `Reservation code: ${reservation.reservationCode}`);
            appendText(card, "p", "", `Seats: ${reservation.seats} · ${money(reservation.amount)}`);
            appendText(card, "p", "", `Created: ${formatDate(reservation.createdAt)}`);
            if (state.user.role !== "CUSTOMER") appendText(card, "p", "", `Customer: ${reservation.customerUsername}`);
            if (reservation.status === "CONFIRMED" && ["CUSTOMER", "ADMIN"].includes(state.user.role)) {
                const edit = appendText(card, "button", "small-button", "Change seats");
                edit.type = "button";
                edit.addEventListener("click", () => openReservationForm(reservation));
                const cancel = appendText(card, "button", "small-button danger", "Cancel reservation");
                cancel.type = "button";
                cancel.addEventListener("click", () => cancelReservation(reservation));
                card.append(edit, cancel);
            }
            list.append(card);
        });
    }

    async function cancelReservation(reservation) {
        if (!window.confirm("Cancel this reservation?")) return;
        try {
            await request(`/reservations/${encodeURIComponent(reservation.id)}`, { method: "DELETE" });
            await Promise.all([loadReservations(), loadEvents()]);
        } catch (error) {
            setMessage($("#reservations-message"), error.message, "error");
        }
    }

    function openReservationForm(reservation) {
        const form = $("#reservation-form");
        form.reset();
        form.elements.id.value = reservation.id;
        form.elements.seats.value = reservation.seats;
        $("#reservation-form-message").textContent = "";
        reservationDialog.showModal();
    }

    async function saveReservation(event) {
        event.preventDefault();
        const form = event.currentTarget;
        const values = new FormData(form);
        const submit = $("#save-reservation");
        submit.disabled = true;
        $("#reservation-form-message").textContent = "";
        try {
            await request(`/reservations/${encodeURIComponent(values.get("id"))}`, {
                method: "PUT",
                body: JSON.stringify({ seats: Number(values.get("seats")) })
            });
            reservationDialog.close();
            await Promise.all([loadReservations(), loadEvents()]);
            setMessage($("#reservations-message"), "Reservation updated.", "success");
        } catch (error) {
            $("#reservation-form-message").textContent = error.message;
        } finally {
            submit.disabled = false;
        }
    }

    async function loadAdminData() {
        const message = $("#admin-message");
        setMessage(message, "Loading administration data...");
        try {
            const [stats, users] = await Promise.all([
                request("/admin/stats"),
                request("/admin/users")
            ]);
            state.users = users;
            renderStats(stats);
            renderUsers();
            setMessage(message);
        } catch (error) {
            setMessage(message, error.message, "error");
        }
    }

    function renderStats(stats) {
        const list = $("#stats-list");
        list.replaceChildren();
        [
            ["Users", stats.users],
            ["Events", stats.events],
            ["Tickets sold", stats.ticketsSold],
            ["Revenue", money(stats.revenue)]
        ].forEach(([label, value]) => {
            const card = document.createElement("article");
            card.className = "stat-card";
            appendText(card, "p", "muted", label);
            appendText(card, "strong", "", value);
            list.append(card);
        });
    }

    function renderUsers() {
        const list = $("#user-list");
        list.replaceChildren();
        state.users.forEach((user) => {
            const card = document.createElement("article");
            card.className = "user-card";
            const details = document.createElement("div");
            appendText(details, "strong", "", user.fullName);
            appendText(details, "p", "muted", `${user.username} · ${user.role}`);
            const actions = document.createElement("div");
            actions.className = "card-actions";
            const edit = appendText(actions, "button", "small-button", "Edit");
            edit.type = "button";
            edit.addEventListener("click", () => openUserForm(user));
            const remove = appendText(actions, "button", "small-button danger", "Delete");
            remove.type = "button";
            remove.addEventListener("click", () => deleteUser(user));
            card.append(details, actions);
            list.append(card);
        });
    }

    function openUserForm(user = null) {
        const form = $("#user-form");
        form.reset();
        form.elements.id.value = user?.id || "";
        form.elements.username.disabled = Boolean(user);
        form.elements.password.required = !user;
        $("#user-dialog-title").textContent = user ? "Edit user" : "New user";
        $("#save-user").textContent = user ? "Save changes" : "Create user";
        $("#user-form-message").textContent = "";
        if (user) {
            form.elements.username.value = user.username;
            form.elements.fullName.value = user.fullName;
            form.elements.role.value = user.role;
            form.elements.password.placeholder = "Leave blank to keep current password";
        } else {
            form.elements.password.placeholder = "";
        }
        userDialog.showModal();
    }

    async function saveUser(event) {
        event.preventDefault();
        const form = event.currentTarget;
        const values = new FormData(form);
        const id = values.get("id");
        const payload = {
            fullName: values.get("fullName").trim(),
            role: values.get("role")
        };
        if (id) {
            if (values.get("password")) payload.password = values.get("password");
        } else {
            payload.username = values.get("username").trim();
            payload.password = values.get("password");
        }
        const submit = $("#save-user");
        submit.disabled = true;
        $("#user-form-message").textContent = "";
        try {
            await request(id ? `/admin/users/${encodeURIComponent(id)}` : "/auth/register", {
                method: id ? "PUT" : "POST",
                body: JSON.stringify(payload)
            });
            userDialog.close();
            await loadAdminData();
        } catch (error) {
            $("#user-form-message").textContent = error.message;
        } finally {
            submit.disabled = false;
        }
    }

    async function deleteUser(user) {
        if (!window.confirm(`Delete user "${user.username}"?`)) return;
        try {
            await request(`/admin/users/${encodeURIComponent(user.id)}`, { method: "DELETE" });
            await loadAdminData();
        } catch (error) {
            setMessage($("#admin-message"), error.message, "error");
        }
    }

    authForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const values = new FormData(authForm);
        const submit = $("#auth-submit");
        submit.disabled = true;
        authMessage.textContent = "";
        try {
            if (state.registering) {
                await request("/auth/register", {
                    method: "POST",
                    body: JSON.stringify({
                        username: values.get("username").trim(),
                        password: values.get("password"),
                        fullName: values.get("fullName").trim(),
                        role: "CUSTOMER"
                    })
                });
                state.registering = false;
                updateAuthMode();
                authMessage.textContent = "Account created. Sign in with your new credentials.";
                authForm.reset();
            } else {
                const session = await request("/auth/login", {
                    method: "POST",
                    body: JSON.stringify({
                        username: values.get("username").trim(),
                        password: values.get("password")
                    })
                });
                saveSession(session);
                authForm.reset();
                showApp();
            }
        } catch (error) {
            authMessage.textContent = error.message;
        } finally {
            submit.disabled = false;
        }
    });

    function updateAuthMode() {
        $("#auth-title").textContent = state.registering ? "Create account" : "Sign in";
        $("#auth-description").textContent = state.registering
            ? "Register as a customer to book tickets."
            : "Sign in to find events and manage reservations.";
        $("#full-name-field").hidden = !state.registering;
        $("#full-name-field").querySelector("input").required = state.registering;
        $("#demo-accounts").hidden = state.registering;
        $("#auth-submit").textContent = state.registering ? "Create account" : "Sign in";
        $("#auth-toggle").textContent = state.registering
            ? "Already have an account? Sign in"
            : "New here? Create a customer account";
        authMessage.textContent = "";
    }

    $("#auth-toggle").addEventListener("click", () => {
        state.registering = !state.registering;
        updateAuthMode();
    });
    document.querySelectorAll(".demo-button").forEach((button) => {
        button.addEventListener("click", () => {
            authForm.elements.username.value = button.dataset.username;
            authForm.elements.password.value = button.dataset.password;
            authMessage.textContent = `${button.querySelector("strong").textContent} demo account selected. Click Sign in to continue.`;
            authForm.elements.password.focus();
        });
    });
    document.querySelectorAll(".tab").forEach((tab) => {
        tab.addEventListener("click", () => setActiveView(tab.dataset.view));
    });
    $("#search-form").addEventListener("submit", (event) => {
        event.preventDefault();
        loadEvents();
    });
    $("#new-event-button").addEventListener("click", () => openEventForm());
    $("#event-form").addEventListener("submit", saveEvent);
    $("#booking-form").addEventListener("submit", bookTickets);
    $("#refresh-reservations").addEventListener("click", loadReservations);
    $("#reservation-form").addEventListener("submit", saveReservation);
    $("#refresh-admin").addEventListener("click", loadAdminData);
    $("#new-user-button").addEventListener("click", () => openUserForm());
    $("#user-form").addEventListener("submit", saveUser);

    if (state.token && state.user) showApp();
    else showAuth();
})();
