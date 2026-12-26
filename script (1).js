// ---------- Helpers ----------
const $ = (id) => document.getElementById(id);
const all = (selector) => document.querySelectorAll(selector);

// Read saved data. If nothing is saved (or it is broken), use the fallback.
function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
const loadList = (key) => {
  const value = load(key, []);
  return Array.isArray(value) ? value : [];
};
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    showAlert("Your browser is blocking storage, so changes will not be saved.");
  }
}

// Create an element. Using textContent keeps typed text from running as code.
function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
function makeButton(text, label, onClick) {
  const button = make("button", "", text);
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.addEventListener("click", onClick);
  return button;
}
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2);

// "2027-03-15" becomes midnight of that day in your time zone
function parseDate(text) {
  const [year, month, day] = text.split("-").map(Number);
  return new Date(year, month - 1, day);
}
function dayKey(date) {
  const two = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
function daysUntil(text) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((parseDate(text) - today) / 86400000);
}
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Each subject always gets the same accent color
function subjectColor(name) {
  const colors = ["#7565d9", "#3ea995", "#d4699a", "#5b8ee6", "#c78a3b"];
  let total = 0;
  for (const letter of name) total += letter.charCodeAt(0);
  return colors[total % colors.length];
}

function showAlert(message) {
  $("alert-text").textContent = message;
  $("alert").hidden = false;
}
$("alert-close").addEventListener("click", () => { $("alert").hidden = true; });

// ---------- Saved data ----------
// The first four keys are the same as before, so old data still works.
const DEFAULT_LENGTHS = { focus: 25, break: 5, long: 15 }; // minutes
const MODE_NAMES = { focus: "Focus", break: "Short break", long: "Long break" };
let exams, tasks, timer, sessions, lengths, studyLog, subject;

function cleanTimer(saved) {
  const mode = saved && MODE_NAMES[saved.mode] ? saved.mode : "focus";
  const fallback = lengths[mode] * 60;
  const remaining = Number.isFinite(saved?.remaining) ? saved.remaining : fallback;
  const total = saved?.total || Math.max(fallback, remaining);
  return { mode, total, remaining, endAt: saved?.endAt || null };
}

function loadState() {
  exams = loadList("sp_exams");
  tasks = loadList("sp_tasks");
  lengths = { ...DEFAULT_LENGTHS, ...load("sp_settings", {}) };
  timer = cleanTimer(load("sp_timer", null));
  sessions = load("sp_sessions", { day: "", count: 0 });
  subject = load("sp_subject", "General");
  studyLog = load("sp_log", null);
  if (!Array.isArray(studyLog)) {
    // First run of this version: keep the sessions already finished today
    studyLog = [];
    if (sessions.day === new Date().toDateString() && sessions.count) {
      studyLog.push({ day: dayKey(new Date()), minutes: sessions.count * 25, subject: "General" });
    }
    save("sp_log", studyLog);
  }
}

// ---------- Navigation ----------
function showView() {
  const wanted = location.hash.slice(1);
  const view = ["timer", "exams", "tasks", "progress"].includes(wanted) ? wanted : "dashboard";
  document.body.dataset.view = view;
  all("[data-views]").forEach((el) => { el.hidden = !el.dataset.views.split(" ").includes(view); });
  all("[data-nav]").forEach((link) => {
    if (link.dataset.nav === view) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  setZen(false);
  renderExams();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", showView);

// ---------- Theme ----------
function isDark() {
  const chosen = document.documentElement.dataset.theme;
  return chosen ? chosen === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
}
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const label = theme === "dark" ? "Light theme" : "Dark theme";
  $("theme-label").textContent = label;
  $("theme").setAttribute("aria-label", "Switch to " + label.toLowerCase());
}
$("theme").addEventListener("click", () => {
  const theme = isDark() ? "light" : "dark";
  applyTheme(theme);
  save("sp_theme", theme);
});

// ---------- Exams ----------
let editingExam = null;

function sortedExams() {
  // Upcoming first (nearest on top), past exams at the bottom
  return [...exams].sort((a, b) => {
    const pastA = daysUntil(a.date) < 0;
    const pastB = daysUntil(b.date) < 0;
    if (pastA !== pastB) return pastA ? 1 : -1;
    return a.date.localeCompare(b.date);
  });
}

function renderExams() {
  const list = $("exam-list");
  list.replaceChildren();
  const dashboard = document.body.dataset.view === "dashboard";
  let shown = sortedExams();
  if (dashboard) shown = shown.filter((e) => daysUntil(e.date) >= 0).slice(0, 3);

  for (const exam of shown) {
    const days = daysUntil(exam.date);
    const item = make("li", "exam");
    item.style.setProperty("--subject", subjectColor(exam.name));

    const count = make("div", "count");
    count.append(
      make("strong", "", days < 0 ? "✓" : days),
      make("small", "", days < 0 ? "done" : days === 1 ? "day left" : "days left")
    );

    const info = make("div", "info");
    const date = parseDate(exam.date).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
    info.append(make("div", "name", exam.name), make("div", "sub", date));
    if (days >= 0) {
      const level = days <= 7 ? "urgent" : days <= 21 ? "soon" : "";
      const text = days === 0 ? "Today" : level === "urgent" ? "This week" : level === "soon" ? "Coming up" : "On the horizon";
      info.append(make("span", "badge " + level, text));
    }

    const actions = make("div", "actions");
    actions.append(
      makeButton("Edit", "Edit " + exam.name, () => startExamEdit(exam)),
      makeButton("Delete", "Delete " + exam.name, () => {
        exams = exams.filter((e) => e.id !== exam.id);
        if (editingExam === exam.id) stopExamEdit();
        save("sp_exams", exams);
        renderAll();
      })
    );
    item.append(count, info, actions);

    if (days >= 0) {
      const prep = make("label", "prep");
      const slider = make("input");
      slider.type = "range";
      slider.min = 0;
      slider.max = 100;
      slider.step = 5;
      slider.value = exam.prep || 0;
      slider.setAttribute("aria-label", "Preparation for " + exam.name);
      const value = make("span", "", slider.value + "% ready");
      slider.addEventListener("input", () => { value.textContent = slider.value + "% ready"; });
      slider.addEventListener("change", () => {
        exam.prep = Number(slider.value);
        save("sp_exams", exams);
        renderRecommendation();
      });
      prep.append("Preparation", slider, value);
      item.append(prep);
    }
    list.append(item);
  }
  $("exam-empty").hidden = shown.length > 0;
}

function startExamEdit(exam) {
  editingExam = exam.id;
  location.hash = "exams";
  $("exam-name").value = exam.name;
  $("exam-date").value = exam.date;
  $("exam-submit").textContent = "Save changes";
  $("exam-cancel").hidden = false;
  setTimeout(() => $("exam-name").focus(), 50);
}
function stopExamEdit() {
  editingExam = null;
  $("exam-form").reset();
  $("exam-submit").textContent = "Add exam";
  $("exam-cancel").hidden = true;
}
$("exam-cancel").addEventListener("click", stopExamEdit);
$("exam-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("exam-name").value.trim();
  const date = $("exam-date").value;
  if (!name || !date) return;
  const existing = exams.find((e) => e.id === editingExam);
  if (existing) Object.assign(existing, { name, date });
  else exams.push({ id: newId(), name, date });
  save("sp_exams", exams);
  stopExamEdit();
  renderAll();
});

// ---------- Tasks ----------
let editingTask = null;
let filter = "all";
const priorityOrder = { high: 0, medium: 1, low: 2 };

function renderTasks() {
  const list = $("task-list");
  list.replaceChildren();
  const wantedPriority = $("priority-filter").value;
  const shown = tasks
    .filter((t) => filter === "all" || t.done === (filter === "done"))
    .filter((t) => !wantedPriority || t.priority === wantedPriority)
    .sort((a, b) => a.done - b.done || priorityOrder[a.priority] - priorityOrder[b.priority]);

  for (const task of shown) {
    const item = make("li", task.done ? "task done" : "task");
    const box = make("input");
    box.type = "checkbox";
    box.checked = task.done;
    box.setAttribute("aria-label", "Mark done: " + task.text);
    box.addEventListener("change", () => {
      task.done = box.checked;
      save("sp_tasks", tasks);
      renderAll();
    });

    const info = make("div", "info");
    info.append(make("div", "name", task.text));
    if (task.subject && task.subject !== "General") info.append(make("div", "sub", task.subject));

    const actions = make("div", "actions");
    actions.append(
      makeButton("Edit", "Edit " + task.text, () => startTaskEdit(task)),
      makeButton("Delete", "Delete " + task.text, () => {
        tasks = tasks.filter((t) => t.id !== task.id);
        if (editingTask === task.id) stopTaskEdit();
        save("sp_tasks", tasks);
        renderAll();
      })
    );
    item.append(box, info, make("span", "priority " + task.priority, task.priority), actions);
    list.append(item);
  }

  const done = tasks.filter((t) => t.done).length;
  $("task-count").textContent = tasks.length ? `${done} of ${tasks.length} done` : "";
  $("task-meter").style.width = (tasks.length ? (done / tasks.length) * 100 : 0) + "%";
  $("task-empty").hidden = shown.length > 0;
  $("task-empty-text").textContent = tasks.length ? "No tasks match this filter." : "A clear desk. Add the first thing you want to study.";
  $("clear-done").hidden = done === 0;
  all("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.filter === filter));
}

function startTaskEdit(task) {
  editingTask = task.id;
  $("task-text").value = task.text;
  $("task-priority").value = task.priority;
  fillSubjects($("task-subject"), task.subject || "General");
  $("task-submit").textContent = "Save changes";
  $("task-cancel").hidden = false;
  $("task-text").focus();
}
function stopTaskEdit() {
  editingTask = null;
  $("task-text").value = "";
  $("task-submit").textContent = "Add task";
  $("task-cancel").hidden = true;
}
$("task-cancel").addEventListener("click", stopTaskEdit);
$("task-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = $("task-text").value.trim();
  if (!text) return;
  const values = { text, priority: $("task-priority").value, subject: $("task-subject").value };
  const existing = tasks.find((t) => t.id === editingTask);
  if (existing) Object.assign(existing, values);
  else tasks.push({ id: newId(), done: false, ...values });
  save("sp_tasks", tasks);
  stopTaskEdit();
  renderAll();
});
all("[data-filter]").forEach((button) => button.addEventListener("click", () => {
  filter = button.dataset.filter;
  renderTasks();
}));
$("priority-filter").addEventListener("change", renderTasks);
$("clear-done").addEventListener("click", () => {
  tasks = tasks.filter((t) => !t.done);
  save("sp_tasks", tasks);
  renderAll();
});

// Subject menus list your exam names
function fillSubjects(select, selected) {
  const names = [...new Set(["General", ...exams.map((e) => e.name), selected])];
  select.replaceChildren(...names.map((name) => new Option(name, name)));
  select.value = selected;
}

// ---------- Recommendation ----------
let recommended = "General";

function renderRecommendation() {
  // Less prepared and closer exams score higher
  const best = exams
    .filter((e) => daysUntil(e.date) >= 0)
    .map((e) => ({ e, score: (110 - (e.prep || 0)) / (daysUntil(e.date) + 1) }))
    .sort((a, b) => b.score - a.score)[0];
  const task = tasks.filter((t) => !t.done).sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority])[0];

  let title = "Add an exam or task";
  let reason = "Your suggestion appears here once there is something to plan around.";
  recommended = "General";
  if (best) {
    const days = daysUntil(best.e.date);
    title = recommended = best.e.name;
    reason = `${days === 0 ? "Exam today" : plural(days, "day") + " left"}, ${best.e.prep || 0}% prepared.`;
  } else if (task) {
    title = task.text;
    recommended = task.subject || "General";
    reason = `Your top open task (${task.priority} priority).`;
  }
  $("next-title").textContent = title;
  $("next-reason").textContent = reason;
  $("next-go").hidden = !best && !task;
}
$("next-go").addEventListener("click", () => {
  subject = recommended;
  save("sp_subject", subject);
  fillSubjects($("timer-subject"), subject);
  location.hash = "timer";
});

// ---------- Analytics ----------
const minutesOn = (key) => studyLog.filter((s) => s.day === key).reduce((sum, s) => sum + s.minutes, 0);

function renderProgress() {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
  const minutes = week.map((d) => minutesOn(dayKey(d)));
  const highest = Math.max(60, ...minutes);

  $("chart").replaceChildren(...week.map((date, i) => {
    const item = make("li");
    if (dayKey(date) === dayKey(now)) item.setAttribute("aria-current", "date");
    const column = make("div", "column");
    const bar = make("div", minutes[i] ? "bar filled" : "bar");
    bar.style.height = (minutes[i] / highest) * 110 + "px";
    column.append(make("span", "", minutes[i] || ""), bar);
    item.append(column, make("span", "", date.toLocaleDateString(undefined, { weekday: "short" })));
    item.title = `${minutes[i]} minutes`;
    return item;
  }));

  const keys = week.map(dayKey);
  const totals = {};
  for (const s of studyLog) {
    if (keys.includes(s.day)) totals[s.subject] = (totals[s.subject] || 0) + s.minutes;
  }
  const rows = Object.entries(totals).sort((a, b) => b[1] - a[1]).map(([name, total]) => {
    const row = make("li");
    row.append(make("span", "", name), make("strong", "", total + " min"));
    return row;
  });
  if (!rows.length) rows.push(make("li", "muted", "Finish a focus session to fill this chart."));
  $("subjects").replaceChildren(...rows);

  const next = sortedExams().find((e) => daysUntil(e.date) >= 0);
  $("stat-exam").textContent = next ? (daysUntil(next.date) === 0 ? "Today" : plural(daysUntil(next.date), "day")) : "–";
  $("stat-tasks").textContent = tasks.filter((t) => !t.done).length;
  $("stat-today").textContent = minutesOn(dayKey(now)) + " min";
  $("stat-week").textContent = minutes.reduce((a, b) => a + b, 0) + " min";
}

// ---------- Timer ----------
// A running timer stores the clock time it ends, so it stays accurate
// after a refresh or while the tab is in the background.
const CIRCUMFERENCE = 2 * Math.PI * 132;
$("ring").style.strokeDasharray = CIRCUMFERENCE;

const secondsLeft = () => (timer.endAt ? Math.max(0, (timer.endAt - Date.now()) / 1000) : timer.remaining);
const sessionsToday = () => (sessions.day === new Date().toDateString() ? sessions.count : 0);
function nextMode() {
  if (timer.mode !== "focus") return "focus";
  return sessionsToday() % 4 === 0 ? "long" : "break"; // long break every 4th session
}

function renderTimer() {
  const left = secondsLeft();
  const whole = Math.ceil(left);
  const clock = String(Math.floor(whole / 60)).padStart(2, "0") + ":" + String(whole % 60).padStart(2, "0");
  const progress = Math.min(1, left / timer.total);
  const running = Boolean(timer.endAt);
  const paused = !running && left > 0 && left < timer.total;
  const finished = left <= 0;

  $("time").textContent = clock;
  $("ring").style.strokeDashoffset = CIRCUMFERENCE * (1 - progress);
  $("ring").style.opacity = progress > 0 ? 1 : 0;
  $("percent").textContent = finished ? "Session complete" : Math.ceil(progress * 100) + "% remaining";
  $("mode-label").textContent = MODE_NAMES[timer.mode];
  $("start").textContent = finished ? "Start " + MODE_NAMES[nextMode()].toLowerCase() : running ? "Pause" : paused ? "Resume" : "Start";
  $("sessions").textContent = sessionsToday();
  all("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === timer.mode));
  all("[data-length]").forEach((input) => { input.disabled = running; });

  $("mini-timer").hidden = !(running || paused);
  $("mini-time").textContent = clock;
  $("mini-mode").textContent = MODE_NAMES[timer.mode] + (paused ? " paused" : "");
  document.title = running ? clock + " · StudyFlow" : "StudyFlow";
}

function setMode(mode) {
  timer = { mode, total: lengths[mode] * 60, remaining: lengths[mode] * 60, endAt: null };
  save("sp_timer", timer);
  renderTimer();
}

// Sound is generated by the browser. It needs one click on the page first.
let audio = null;
function unlockAudio() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  if (!audio) audio = new AudioCtx();
  if (audio.state !== "running") audio.resume().catch(() => {});
}
document.addEventListener("click", unlockAudio);
function beep() {
  unlockAudio();
  if (!audio) return;
  for (let i = 0; i < 4; i++) {
    const start = audio.currentTime + 0.05 + i * 0.45;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(0.3, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.35);
  }
}

function finishTimer() {
  // If another tab already handled this session, just copy its result
  const saved = load("sp_timer", null);
  if (saved && saved.endAt !== timer.endAt) {
    loadState();
    renderAll();
    return;
  }
  const ended = new Date(timer.endAt);
  const wasFocus = timer.mode === "focus";
  timer = { ...timer, remaining: 0, endAt: null };
  save("sp_timer", timer);

  if (wasFocus) {
    const day = ended.toDateString();
    sessions = { day, count: sessions.day === day ? sessions.count + 1 : 1 };
    save("sp_sessions", sessions);
    studyLog.push({ day: dayKey(ended), minutes: Math.round(timer.total / 60), subject });
    save("sp_log", studyLog);
  }
  renderAll();
  showAlert(wasFocus ? "Focus session complete. Time for a break." : "Break is over. Ready to focus again?");
  beep();
  const card = $("timer-card");
  card.classList.remove("flash");
  void card.offsetWidth; // restarts the animation
  card.classList.add("flash");
}

function tick() {
  if (timer.endAt && Date.now() >= timer.endAt) finishTimer();
  else renderTimer();
}

$("start").addEventListener("click", () => {
  unlockAudio();
  if (secondsLeft() <= 0) setMode(nextMode());
  if (timer.endAt) {
    timer.remaining = secondsLeft();
    timer.endAt = null;
  } else {
    timer.endAt = Date.now() + timer.remaining * 1000;
    $("alert").hidden = true;
  }
  save("sp_timer", timer);
  renderTimer();
});
$("reset").addEventListener("click", () => setMode(timer.mode));
all("[data-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
all("[data-length]").forEach((input) => input.addEventListener("change", () => {
  const mode = input.dataset.length;
  lengths[mode] = Math.min(180, Math.max(1, Math.round(Number(input.value)) || DEFAULT_LENGTHS[mode]));
  input.value = lengths[mode];
  save("sp_settings", lengths);
  if (mode === timer.mode && !timer.endAt) setMode(mode);
}));
$("timer-subject").addEventListener("change", (event) => {
  subject = event.target.value;
  save("sp_subject", subject);
});

function setZen(on) {
  document.body.classList.toggle("zen", on);
  $("zen").textContent = on ? "Exit focus view" : "Focus view";
}
$("zen").addEventListener("click", () => setZen(!document.body.classList.contains("zen")));
document.addEventListener("keydown", (event) => { if (event.key === "Escape") setZen(false); });

// ---------- Start the app ----------
function renderAll() {
  const now = new Date();
  $("today").textContent = now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  $("greeting").textContent = now.getHours() < 12 ? "Good morning" : now.getHours() < 17 ? "Good afternoon" : "Good evening";
  all("[data-length]").forEach((input) => { input.value = lengths[input.dataset.length]; });
  fillSubjects($("timer-subject"), subject);
  fillSubjects($("task-subject"), $("task-subject").value || "General");
  renderExams();
  renderTasks();
  renderRecommendation();
  renderProgress();
  renderTimer();
}

loadState();
applyTheme(isDark() ? "dark" : "light");
renderAll();
showView();
tick();
setInterval(tick, 250); // the only timer loop

document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
// Keep two open tabs in step
window.addEventListener("storage", () => { loadState(); renderAll(); });
// Refresh dates after midnight
let currentDay = dayKey(new Date());
setInterval(() => {
  if (currentDay !== dayKey(new Date())) {
    currentDay = dayKey(new Date());
    renderAll();
  }
}, 30000);

// Everything loaded, so hide the warning in index.html
document.getElementById("load-warning")?.remove();
