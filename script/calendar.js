import { db, auth } from "./firebase.js";
import {
    collection,
    addDoc,
    getDocs,
    getDoc,
    query,
    where,
    updateDoc,
    deleteDoc,
    doc,
    Timestamp,
    setDoc
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

const START_HOUR = 6;
const END_HOUR = 22;

const HOUR_HEIGHT = 60;

let currentMonday = getMonday(new Date());
let appointments = [];
let selectedAppointmentId = null;
const checklistSaveQueues = new Map();
let appointmentDescriptionChecks = [];
let renderedDescription = "";

async function ensureUserDoc(user) {

    const ref = doc(db, "users", user.uid);
    const snap = await getDoc(ref);

    if (!snap.exists()) {
        await setDoc(ref, {
            email: user.email,
            role: "viewer"
        });
    }
}

let isAdmin = false;

onAuthStateChanged(auth, async (user) => {
    if (!user) return;

    await ensureUserDoc(user);

    const ref = doc(db, "users", user.uid);
    const snap = await getDoc(ref);

    const data = snap.data();

    isAdmin = data.role === "admin";

    document.getElementById("saveAppointment").style.display =
        isAdmin ? "block" : "none";

    document.getElementById("deleteAppointment").style.display =
        isAdmin ? "block" : "none";

    document.getElementById("copyAppointment").style.display =
        isAdmin ? "block" : "none";

    await loadWeek();
});

document.getElementById("prevWeek").onclick = () => {
    currentMonday.setDate(currentMonday.getDate() - 7);
    loadWeek();
};

document.getElementById("nextWeek").onclick = () => {
    currentMonday.setDate(currentMonday.getDate() + 7);
    loadWeek();
};

async function loadWeek() {

    const user = auth.currentUser;
    if (!user) return;

    const start = new Date(currentMonday);
    start.setHours(0, 0, 0, 0);

    const end = new Date(currentMonday);
    end.setDate(end.getDate() + 7);
    end.setHours(0, 0, 0, 0);

    const weekNumber = getWeekNumber(start);
    document.getElementById("weekTitle").innerHTML = `
        <span class="weekNumber">Week ${weekNumber}</span>
        <span class="weekDates">${formatDate(start)} - ${formatDate(end)}</span>
    `;

    await loadAppointments(start, end);

    console.log(getWeeklyWorkTime());

    renderCalendar(start);
}

function renderCurrentTimeLine(col, day) {

    const now = new Date();

    if (day.toDateString() !== now.toDateString()) return;

    const minutes =
        (now.getHours() - START_HOUR) * 60 +
        now.getMinutes();

    if (minutes < 0 || minutes > (END_HOUR - START_HOUR) * 60)
        return;

    const line = document.createElement("div");
    line.className = "current-time-line";

    line.style.top = minutes + "px";

    col.appendChild(line);
}

async function loadAppointments(weekStart, weekEnd) {

    appointments = [];

    const q = query(
        collection(db, "calendar"),
        where("start", "<", Timestamp.fromDate(weekEnd)),
        where("end", ">", Timestamp.fromDate(weekStart))
    );

    const snap = await getDocs(q);

    snap.forEach((docSnap) => {
        const data = docSnap.data();

        appointments.push({
            id: docSnap.id,
            ...data,
            descriptionChecks: Array.isArray(data.descriptionChecks)
                ? data.descriptionChecks.map(checked => checked === true)
                : []
        });
    });
}

function renderWeekHeader(weekDays) {
    const header = document.getElementById("calendarHeader");
    header.innerHTML = "";

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    header.style.display = "grid";
    header.style.gridTemplateColumns = "80px repeat(7, 1fr)";
    header.style.border = "1px solid #dee2e6";

    const empty = document.createElement("div");
    header.appendChild(empty);

    weekDays.forEach(day => {

        const cell = document.createElement("div");

        const isToday =
            day.toDateString() === today.toDateString();

        const name = day.toLocaleDateString("en-GB", {
            weekday: "short"
        });

        const date = day.getDate();

        cell.innerHTML = `
            <div style="font-weight:600">${name}</div>
            <div style="font-size:12px;opacity:0.7">${date}</div>
        `;

        cell.style.textAlign = "center";
        cell.style.padding = "8px 0";
        cell.style.borderLeft = "1px solid #eee";

        if (isToday) {
            cell.classList.add("today-column");
        }

        header.appendChild(cell);
    });
}

function renderCalendar(weekStart) {

    const container = document.getElementById("calendarGrid");
    container.innerHTML = "";

    container.style.display = "grid";
    container.style.gridTemplateColumns = "80px repeat(7, 1fr)";

    const weekDays = [];

    for (let i = 0; i < 7; i++) {
        const d = new Date(weekStart);
        d.setDate(d.getDate() + i);
        weekDays.push(d);
    }

    const timeCol = document.createElement("div");
    timeCol.className = "timeColumn";
    timeCol.style.position = "relative";
    timeCol.style.height = "900px";

    for (let hour = START_HOUR; hour <= END_HOUR; hour++) {

        for (let m = 0; m < 60; m += 20) {

            if (hour === END_HOUR && m > 0) continue;

            const label = document.createElement("div");
            label.className = "time-label";

            const top = ((hour - START_HOUR) * 60) + m;

            label.style.position = "absolute";
            label.style.top = top + "px";

            label.innerText =
                `${String(hour).padStart(2, "0")}:${String(m).padStart(2, "0")}`;

            if (label.innerText != "06:00" && label.innerText != "22:00") {
                timeCol.appendChild(label);
            }
        }
    }

    container.appendChild(timeCol);

    weekDays.forEach(day => {

        const col = document.createElement("div");
        col.className = "dayColumn";

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const isToday =
            day.toDateString() === today.toDateString();

        if (isToday) {
            col.classList.add("today-column");
        }

        col.style.position = "relative";
        col.style.height = ((END_HOUR - START_HOUR) * HOUR_HEIGHT) + "px";

        col.onclick = (e) => {

            const rect = col.getBoundingClientRect();
            const y = e.clientY - rect.top;

            const minutesFromTop = Math.floor(y / 10) * 10;

            const date = new Date(day);
            date.setHours(START_HOUR, 0, 0, 0);
            date.setMinutes(date.getMinutes() + minutesFromTop);

            openNewAppointment(date);
        };

        col.addEventListener("mousemove", (e) => {

            const tooltip = document.getElementById("timeTooltip");

            const rect = col.getBoundingClientRect();

            const y = e.clientY - rect.top;

            const totalMinutes = START_HOUR * 60 + Math.floor(y / 10) * 10;

            const hour = Math.floor(totalMinutes / 60);
            const min = totalMinutes % 60;

            tooltip.style.display = "block";

            tooltip.style.left = (e.clientX + 12) + "px";
            tooltip.style.top = (e.clientY + 12) + "px";

            tooltip.innerText =
                `${String(hour).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
        });

        col.addEventListener("mouseleave", () => {
            document.getElementById("timeTooltip").style.display = "none";
        });

        renderEventsForDay(col, day);

        renderCurrentTimeLine(col, day);

        container.appendChild(col);

        renderWeekHeader(weekDays);
    });
}

function renderEventsForDay(col, day) {

    const dayStart = new Date(day);
    dayStart.setHours(0, 0, 0, 0);

    const dayEnd = new Date(day);
    dayEnd.setHours(23, 59, 59, 999);

    const dayAppointments = appointments
        .filter(appt => {

            // Day filter
            const start = appt.start.toDate();
            const end = appt.end.toDate();

            return start < dayEnd && end > dayStart;
        })
        .sort((a, b) => a.start.toDate() - b.start.toDate());

    const layout = [];

    for (const appt of dayAppointments) {

        const start = appt.start.toDate();
        const end = appt.end.toDate();

        let placed = false;

        for (let column = 0; !placed; column++) {

            const collision = layout.some(item =>
                item.column === column &&
                start < item.end &&
                end > item.start
            );

            if (!collision) {

                layout.push({
                    appt,
                    start,
                    end,
                    column
                });

                placed = true;
            }
        }
    }

    layout.forEach(item => {

        const overlapping = layout.filter(other =>
            item.start < other.end &&
            item.end > other.start
        );

        item.columns =
            Math.max(...overlapping.map(o => o.column)) + 1;
    });

    layout.forEach(item => {

        const { appt, start, end } = item;

        const event = document.createElement("div");
        event.className = "event";

        const pad = n => n.toString().padStart(2, "0");

        const timeRange =
            `${pad(start.getHours())}:${pad(start.getMinutes())} - ` +
            `${pad(end.getHours())}:${pad(end.getMinutes())}`;

        const startMinutes =
            start.getHours() * 60 + start.getMinutes();

        const endMinutes =
            end.getHours() * 60 + end.getMinutes();

        const hours = Math.floor((endMinutes - startMinutes) / 60);
        const minutes = ((endMinutes - startMinutes) % 60);
        const totalTime = `${hours}h ${minutes}m`;

        const tagsHtml = (appt.tags || [])
            .map(tag => `<span class="event-tag">${tag}</span>`)
            .join("");

        event.innerHTML = `
            <div class="event-title">${appt.title}</div>
            <div class="event-time">${timeRange} | ${totalTime}</div>

            ${appt.description
                ? `<div class="event-desc">${appt.description}</div>`
                : ""}

            ${tagsHtml
                ? `<div class="event-tags">${tagsHtml}</div>`
                : ""}
        `;

        const top = startMinutes - START_HOUR * 60;
        const height = Math.max(endMinutes - startMinutes, 10);

        event.style.position = "absolute";
        event.style.top = Math.floor(top / 10) * 10 + "px";
        event.style.height = Math.floor(height / 10) * 10 + "px";

        const gap = 2;
        const width = 100 / item.columns;

        event.style.left = `calc(${width * item.column}% + ${gap}px)`;
        event.style.width = `calc(${width}% - ${gap * 2}px)`;

        event.style.background = appt.color || "#7a0035";

        event.onclick = (e) => {
            e.stopPropagation();
            openEditAppointment(appt);
        };

        col.appendChild(event);
    });
}

function getDescriptionItems(description) {
    return (description || "")
        .split(/\r?\n/)
        .map(item => item.trim())
        .filter(Boolean);
}

function getDescriptionChecks(description, previousDescription, previousChecks) {
    const previousItems = getDescriptionItems(previousDescription);
    const checksByItem = new Map();

    previousItems.forEach((item, index) => {
        const checks = checksByItem.get(item) || [];
        checks.push(previousChecks[index] === true);
        checksByItem.set(item, checks);
    });

    return getDescriptionItems(description).map(item => {
        const checks = checksByItem.get(item);
        return checks?.length ? checks.shift() : false;
    });
}

function renderDescriptionChecklist(description, checks = []) {
    const container = document.getElementById("appointmentDescriptionChecklist");
    const items = getDescriptionItems(description);

    renderedDescription = description || "";
    appointmentDescriptionChecks = items.map((_, index) => checks[index] === true);
    container.innerHTML = "";

    items.forEach((item, index) => {
        const label = document.createElement("label");
        label.className = "appointment-description-checklist-item";

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = appointmentDescriptionChecks[index];
        checkbox.setAttribute("aria-label", item);
        checkbox.addEventListener("change", async () => {
            const previousValue = appointmentDescriptionChecks[index];
            appointmentDescriptionChecks[index] = checkbox.checked;

            const appt = appointments.find(
                appointment => appointment.id === selectedAppointmentId
            );
            if (!appt) return;

            const previousChecks = appt.descriptionChecks;
            appt.descriptionChecks = [...appointmentDescriptionChecks];

            try {
                await saveDescriptionChecks(appt);
            } catch (error) {
                appointmentDescriptionChecks[index] = previousValue;
                appt.descriptionChecks = previousChecks;
                checkbox.checked = previousValue;
                console.error("Could not save appointment checklist.", error);
                window.alert("Could not save checklist item. Please try again.");
            }
        });

        const text = document.createElement("span");
        text.textContent = item;

        label.append(checkbox, text);
        container.appendChild(label);
    });
}

document.getElementById("appointmentDescription").addEventListener("input", event => {
    const description = event.target.value;
    const checks = getDescriptionChecks(
        description,
        renderedDescription,
        appointmentDescriptionChecks
    );
    renderDescriptionChecklist(description, checks);
});

function saveDescriptionChecks(appt) {
    const previousSave = checklistSaveQueues.get(appt.id) || Promise.resolve();
    const save = previousSave.catch(() => {}).then(() =>
        updateDoc(doc(db, "calendar", appt.id), {
            descriptionChecks: [...appt.descriptionChecks]
        })
    );

    checklistSaveQueues.set(appt.id, save);

    return save.finally(() => {
        if (checklistSaveQueues.get(appt.id) === save) {
            checklistSaveQueues.delete(appt.id);
        }
    });
}

function getWeeklyWorkTime() {
    let totalMinutes = 0;

    const weekStart = new Date(currentMonday);
    weekStart.setHours(0, 0, 0, 0);

    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 7);

    appointments.forEach(appt => {
        const tags = appt.tags || [];

        if (!tags.includes("work")) return;

        const start = appt.start.toDate();
        const end = appt.end.toDate();

        if (start >= weekEnd || end <= weekStart) return;

        const actualStart = start < weekStart ? weekStart : start;
        const actualEnd = end > weekEnd ? weekEnd : end;

        totalMinutes += (actualEnd - actualStart) / (1000 * 60);
    });

    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    return `${hours}h ${minutes}m`;
}

function renderTagSuggestions() {

    const container =
        document.getElementById("tagSuggestions");

    container.innerHTML = "";

    getAllTags().forEach(tag => {

        const badge = document.createElement("span");

        badge.className =
            "badge bg-secondary me-1 mb-1";

        badge.style.cursor = "pointer";

        badge.innerText = tag;

        badge.onclick = () => {

            const input =
                document.getElementById("appointmentTags");

            const current = input.value
                .split(",")
                .map(t => t.trim())
                .filter(Boolean);

            if (!current.includes(tag)) {

                current.push(tag);

                input.value = current.join(", ");
            }
        };

        container.appendChild(badge);
    });
}

const modal = new bootstrap.Modal(
    document.getElementById("appointmentModal")
);
const copyAppointmentButton = document.getElementById("copyAppointment");
const copyAppointmentControls = document.getElementById("copyAppointmentControls");
const copyAppointmentStart = document.getElementById("copyAppointmentStart");

const appointmentColorInput = document.getElementById("appointmentColor");
const appointmentColorSwatches = document.querySelectorAll(".appointment-color-swatch");

function resetCopyAppointmentForm() {
    copyAppointmentControls.hidden = true;
    copyAppointmentStart.value = "";
    copyAppointmentStart.required = true;
    copyAppointmentButton.textContent = "Copy to date";
}

function setAppointmentColor(color) {
    appointmentColorInput.value = color;

    appointmentColorSwatches.forEach(button => {
        button.setAttribute(
            "aria-pressed",
            String(button.dataset.appointmentColor.toLowerCase() === color.toLowerCase())
        );
    });
}

appointmentColorSwatches.forEach(button => {
    button.onclick = () => setAppointmentColor(button.dataset.appointmentColor);
});

appointmentColorInput.addEventListener("input", () => {
    setAppointmentColor(appointmentColorInput.value);
});

function openNewAppointment(date) {

    selectedAppointmentId = null;
    resetCopyAppointmentForm();

    document.getElementById("appointmentTitle").value = "";
    document.getElementById("appointmentDescription").value = "";
    renderDescriptionChecklist("");
    document.getElementById("appointmentTags").value = "";
    setAppointmentColor("#7a0035");

    document.getElementById("appointmentStart").value = toLocalInput(date);
    document.getElementById("appointmentEnd").value = toLocalInput(
        new Date(date.getTime() + 60 * 60 * 1000)
    );

    renderTagSuggestions();

    modal.show();
}

function openEditAppointment(appt) {

    selectedAppointmentId = appt.id;
    resetCopyAppointmentForm();

    document.getElementById("appointmentTitle").value = appt.title;
    document.getElementById("appointmentDescription").value = appt.description || "";
    renderDescriptionChecklist(appt.description, appt.descriptionChecks);
    document.getElementById("appointmentTags").value =
        (appt.tags || []).join(", ");
    setAppointmentColor(appt.color || "#7a0035");

    document.getElementById("appointmentStart").value =
        toLocalInput(appt.start.toDate());

    document.getElementById("appointmentEnd").value =
        toLocalInput(appt.end.toDate());

    renderTagSuggestions();

    if (!isAdmin) {
        document.getElementById("appointmentTitle").disabled = true;
        document.getElementById("appointmentDescription").disabled = true;
        document.getElementById("appointmentTags").disabled = true;
        document.getElementById("appointmentStart").disabled = true;
        document.getElementById("appointmentEnd").disabled = true;
        appointmentColorInput.disabled = true;
        appointmentColorSwatches.forEach(button => button.disabled = true);
        document.querySelector(".btn-secondary").innerText = "Octis";
        const badge = document.querySelectorAll("#tagSuggestions span.badge");
        for (let index = 0; index < badge.length; index++) {
            const element = badge[index];
            element.style.pointerEvents = "none";
            element.style.opacity = "0.25";
        }

    }

    modal.show();
}

document.getElementById("saveAppointment").onclick = async () => {

    const user = auth.currentUser;
    if (!user) return;

    const tags = document.getElementById("appointmentTags")
        .value
        .split(",")
        .map(t => t.trim().toLowerCase())
        .filter(t => t.length > 0);

    const description = document.getElementById("appointmentDescription").value;
    const existingAppointment = appointments.find(appt => appt.id === selectedAppointmentId);
    const descriptionChecks = getDescriptionChecks(
        description,
        renderedDescription,
        appointmentDescriptionChecks
    );

    const data = {
        uid: user.uid,
        title: document.getElementById("appointmentTitle").value,
        description,
        descriptionChecks,
        color: document.getElementById("appointmentColor").value,
        tags: tags,
        start: Timestamp.fromDate(
            new Date(document.getElementById("appointmentStart").value)
        ),
        end: Timestamp.fromDate(
            new Date(document.getElementById("appointmentEnd").value)
        )
    };

    if (selectedAppointmentId) {
        await updateDoc(doc(db, "calendar", selectedAppointmentId), data);
    } else {
        await addDoc(collection(db, "calendar"), data);
    }

    modal.hide();
    loadWeek();
};

document.getElementById("deleteAppointment").onclick = async () => {

    if (!selectedAppointmentId) return;

    await deleteDoc(doc(db, "calendar", selectedAppointmentId));

    modal.hide();
    loadWeek();
};

copyAppointmentButton.onclick = async () => {

    if (!selectedAppointmentId) return;

    const appt = appointments.find(a => a.id === selectedAppointmentId);
    if (!appt) return;

    if (copyAppointmentControls.hidden) {
        copyAppointmentStart.value = toLocalInput(appt.start.toDate());
        copyAppointmentControls.hidden = false;
        copyAppointmentButton.textContent = "Copy appointment";
        copyAppointmentStart.focus();
        return;
    }

    if (!copyAppointmentStart.reportValidity()) return;

    const user = auth.currentUser;
    if (!user) return;

    const start = new Date(copyAppointmentStart.value);
    const duration = appt.end.toDate().getTime() - appt.start.toDate().getTime();

    await addDoc(collection(db, "calendar"), {
        uid: user.uid,
        title: appt.title,
        description: appt.description || "",
        descriptionChecks: [...(appt.descriptionChecks || [])],
        color: appt.color || "#7a0035",
        tags: [...(appt.tags || [])],
        start: Timestamp.fromDate(start),
        end: Timestamp.fromDate(new Date(start.getTime() + duration))
    });

    currentMonday = getMonday(start);
    resetCopyAppointmentForm();
    modal.hide();
    await loadWeek();
};

function getMonday(date) {
    const d = new Date(date);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    return new Date(d.setDate(diff));
}

function getWeekNumber(date) {
    const day = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = day.getUTCDay() || 7;
    day.setUTCDate(day.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(day.getUTCFullYear(), 0, 1));
    return Math.ceil((((day - yearStart) / 86400000) + 1) / 7);
}

function formatDate(date) {
    return date.toLocaleDateString("en-GB");
}

function getAllTags() {

    const tags = new Set();

    appointments.forEach(appt => {
        (appt.tags || []).forEach(tag => tags.add(tag));
    });

    return [...tags].sort();
}

function toLocalInput(date) {

    const pad = n => n.toString().padStart(2, "0");

    return (
        date.getFullYear() + "-" +
        pad(date.getMonth() + 1) + "-" +
        pad(date.getDate()) + "T" +
        pad(date.getHours()) + ":" +
        pad(date.getMinutes())
    );
}

function pad(n) {
    return n.toString().padStart(2, "0");
}

setInterval(loadWeek, 30000);