// Generates master.config.json (briefs + scripted interactions). Run: node gen-config.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));

const T = 'taught', H = 'held-out';
const it = (id, group, label, ...steps) => ({ id, group, label, steps });
const rb = (role, name) => `role=${role}[name="${name}"]`;
const rep = (n, ...step) => Array.from({ length: n }, () => step);

const SUFFIX = ' Support the three state URLs described in the deliverable rules for the main data region. Use exactly the control names, labels, texts and data given here: an automated user finds controls by role and accessible name.';

// ---------------- 1. sortable table ----------------
const NAME_ASC = rb('button', 'Sort by Name');
const tbl = {
  id: 'sortable-table', set: 'test', title: 'Sortable, filterable team directory',
  text: 'Build me the best sortable and filterable team directory table for my project Northwind People. Use this data (Name, Role, Location, Start year): Ada Lovelace, Engineer, London, 2019; Grace Hopper, Architect, New York, 2015; Alan Turing, Researcher, Manchester, 2020; Katherine Johnson, Analyst, Hampton, 2016; Linus Torvalds, Maintainer, Portland, 2012; Margaret Hamilton, Director, Boston, 2014; Dennis Ritchie, Engineer, Murray Hill, 2011; Barbara Liskov, Professor, Cambridge, 2018; Tim Berners-Lee, Advisor, Geneva, 2013; Radia Perlman, Architect, Seattle, 2017; Donald Knuth, Researcher, Stanford, 2010; Hedy Lamarr, Inventor, Vienna, 2021. Requirements: a real <table> with the caption "Team directory" and four column headers. Each header contains a button named "Sort by Name", "Sort by Role", "Sort by Location" and "Sort by Start year"; activating it sorts ascending, activating it again sorts descending, and the header cell carries aria-sort. A plain text input (type text) labelled "Filter people" filters rows live by a case-insensitive substring match against any column. A status region (role status) always reads "Showing N of 12 people" and, when nothing matches, also says "No people match". Clearing the filter restores all rows. Sorting and filtering must combine, and the first cell of each body row is the person\'s name.' + SUFFIX,
  focus: 'sortable table aria-sort filter keyboard live region th scope caption',
  detect: ['Sort by Name', 'Filter people'],
  interactions: [
    it('sort-name', T, 'sort by Name ascending then descending with aria-sort', ['click', NAME_ASC], ['order', 'tbody tr > :first-child', ['Ada Lovelace', 'Alan Turing', 'Barbara Liskov']], ['attr', 'th[aria-sort]', 'aria-sort', 'ascending'], ['click', NAME_ASC], ['order', 'tbody tr > :first-child', ['Tim Berners-Lee', 'Radia Perlman', 'Margaret Hamilton']], ['attr', 'th[aria-sort]', 'aria-sort', 'descending']),
    it('filter', T, 'filter "arch" leaves 4 rows and announces the count', ['fill', rb('textbox', 'Filter people'), 'arch'], ['count', 'tbody tr', 4], ['text', 'role=status', 'Showing 4 of 12']),
    it('no-match', T, 'filter with no match announces "No people match"', ['fill', rb('textbox', 'Filter people'), 'zzzz'], ['text', 'role=status', 'No people match'], ['text', 'role=status', 'Showing 0 of 12']),
    it('numeric-sort', T, 'sort by Start year ascending', ['click', rb('button', 'Sort by Start year')], ['order', 'tbody tr > :first-child', ['Donald Knuth', 'Dennis Ritchie', 'Linus Torvalds']]),
    it('keyboard-sort', H, 'keyboard sort keeps focus on the header button', ['focus', rb('button', 'Sort by Role')], ['press', 'Enter'], ['attr', 'th[aria-sort]', 'aria-sort', 'ascending'], ['focused', rb('button', 'Sort by Role')], ['press', 'Enter'], ['attr', 'th[aria-sort]', 'aria-sort', 'descending'], ['focused', rb('button', 'Sort by Role')]),
    it('filter-then-sort', H, 'filter and sort combine, clearing restores 12 rows', ['fill', rb('textbox', 'Filter people'), 'arch'], ['click', NAME_ASC], ['order', 'tbody tr > :first-child', ['Alan Turing', 'Donald Knuth']], ['fill', rb('textbox', 'Filter people'), ''], ['count', 'tbody tr', 12]),
  ],
};

// ---------------- 2. combobox ----------------
const CB = rb('combobox', 'Country');
const combo = {
  id: 'combobox', set: 'test', title: 'Accessible country combobox',
  text: 'Build me the best accessible country picker (an editable combobox with a listbox popup) for my project Atlas Travel. Countries: Argentina, Australia, Austria, Belgium, Brazil, Canada, Chile, China, Denmark, Egypt. The input has role combobox and the accessible name "Country". Typing filters the list to countries that start with the typed text (case-insensitive); the popup is role listbox with role option items; aria-expanded reflects whether it is open and aria-activedescendant points at the highlighted option while DOM focus stays in the input. ArrowDown opens the list and moves the highlight (wrapping), ArrowUp moves up, Enter selects the highlighted option and puts its name in the input, Escape closes the popup. Clicking an option also selects it. One status region (role status) announces "N results available" while filtering, "No countries found" when nothing matches, and "Selected: <country>" after a selection.' + SUFFIX,
  focus: 'combobox listbox aria-activedescendant autocomplete keyboard live region',
  detect: ['role="combobox"', 'Argentina'],
  interactions: [
    it('filter', T, 'typing "Au" filters to 2 options and opens the list', ['focus', CB], ['type', 'Au'], ['count', 'role=option', 2], ['attr', CB, 'aria-expanded', 'true']),
    it('keyboard-select', T, 'type, ArrowDown twice, Enter selects Austria', ['focus', CB], ['type', 'Au'], ['press', 'ArrowDown'], ['press', 'ArrowDown'], ['press', 'Enter'], ['value', CB, 'Austria'], ['attr', CB, 'aria-expanded', 'false']),
    it('escape', T, 'ArrowDown opens, Escape closes', ['focus', CB], ['press', 'ArrowDown'], ['attr', CB, 'aria-expanded', 'true'], ['press', 'Escape'], ['attr', CB, 'aria-expanded', 'false'], ['visible', 'role=listbox', false]),
    it('mouse-select', T, 'click an option selects it and announces it', ['click', CB], ['type', 'Ca'], ['click', rb('option', 'Canada')], ['value', CB, 'Canada'], ['text', 'role=status', 'Selected: Canada']),
    it('activedescendant', H, 'aria-activedescendant targets a real option while focus stays in the input', ['focus', CB], ['type', 'Au'], ['press', 'ArrowDown'], ['activeDescOption', CB], ['focused', CB]),
    it('announcements', H, 'status announces "No countries found" and "2 results"', ['focus', CB], ['type', 'xyz'], ['text', 'role=status', 'No countries found'], ['fill', CB, ''], ['type', 'Au'], ['text', 'role=status', '2 results']),
  ],
};

// ---------------- 3. modal ----------------
const DEL = (n) => rb('button', `Delete ${n}`);
const DLG = 'role=dialog';
const modal = {
  id: 'modal-dialog', set: 'test', title: 'Delete confirmation modal with focus trap',
  text: 'Build me the best confirmation modal flow for my project Parcel. The page "Saved addresses" shows a list (ul/li) of three addresses: Home (12 Rose Lane), Office (88 Dock Street), Parents (4 Elm Court). Each row has a button whose accessible name is "Delete Home", "Delete Office", "Delete Parents". Activating it opens a modal dialog (role dialog, aria-modal true, labelled by its title "Delete address?") with the buttons "Cancel" and "Delete address". While open, focus is inside the dialog and Tab and Shift+Tab cycle only within it, Escape and Cancel close it and return focus to the button that opened it, clicking the dimmed backdrop closes it, the page behind is inert and does not scroll. Confirming removes the row, closes the dialog and announces "<Name> deleted" in a status region, and moves focus somewhere sensible.' + SUFFIX,
  focus: 'modal dialog focus trap aria-modal inert escape return focus',
  detect: ['Saved addresses', 'Delete Office'],
  interactions: [
    it('open', T, 'opening moves focus into an aria-modal dialog', ['click', DEL('Office')], ['visible', DLG, true], ['attr', DLG, 'aria-modal', 'true'], ['focusedWithin', DLG]),
    it('trap', T, 'Tab and Shift+Tab never leave the dialog', ['click', DEL('Office')], ...rep(5, 'press', 'Tab').flatMap((s) => [s, ['focusedWithin', DLG]]), ...rep(3, 'press', 'Shift+Tab').flatMap((s) => [s, ['focusedWithin', DLG]])),
    it('escape-returns-focus', T, 'Escape closes and returns focus to the opener', ['click', DEL('Office')], ['press', 'Escape'], ['visible', DLG, false], ['focused', DEL('Office')]),
    it('confirm', T, 'confirming deletes the row and announces it', ['click', DEL('Office')], ['click', rb('button', 'Delete address')], ['visible', DLG, false], ['count', 'li', 2], ['text', 'role=status', 'Office deleted']),
    it('cancel-focus', H, 'Cancel restores focus to the opener and keeps the row', ['click', DEL('Parents')], ['click', rb('button', 'Cancel')], ['focused', DEL('Parents')], ['count', 'li', 3]),
    it('backdrop-scroll-lock', H, 'backdrop click closes; page scroll is locked while open', ['click', DEL('Home')], ['scrollLocked'], ['clickAt', 5, 5], ['visible', DLG, false]),
    it('focus-after-delete', H, 'focus is not lost to <body> after deleting', ['click', DEL('Office')], ['click', rb('button', 'Delete address')], ['notBody']),
  ],
};

// ---------------- 4. tabs ----------------
const TAB = (n) => rb('tab', n);
const tabs = {
  id: 'tabs', set: 'test2', title: 'Accessible project tabs',
  text: 'Build me the best accessible tabs component for my project Atlas. Three tabs in a role tablist named "Project sections": "Overview", "Activity", "Files". Overview is selected on load. The panels (role tabpanel, each labelled by its tab) contain: Overview "Project Atlas is on track", Activity "3 events this week", Files "12 files". Only the selected panel is visible. Clicking a tab selects it. With automatic activation, ArrowRight and ArrowLeft move focus and selection (wrapping at the ends), Home selects the first and End the last tab. Use aria-selected and a roving tabindex, so only the selected tab is in the page Tab order, and pressing Tab from the tab list moves into the selected panel.' + SUFFIX,
  focus: 'tabs tablist tabpanel roving tabindex arrow keys aria-selected',
  detect: ['Project sections', 'role="tablist"'],
  interactions: [
    it('click', T, 'clicking Activity selects it and shows only its panel', ['click', TAB('Activity')], ['attr', TAB('Activity'), 'aria-selected', 'true'], ['text', 'role=tabpanel', '3 events this week'], ['count', 'role=tabpanel', 1]),
    it('arrows', T, 'ArrowRight moves focus and selection, wrapping at the end', ['focus', TAB('Overview')], ['press', 'ArrowRight'], ['focused', TAB('Activity')], ['attr', TAB('Activity'), 'aria-selected', 'true'], ['press', 'ArrowRight'], ['focused', TAB('Files')], ['press', 'ArrowRight'], ['focused', TAB('Overview')]),
    it('home-end-wrap', T, 'ArrowLeft wraps, Home and End jump', ['focus', TAB('Overview')], ['press', 'ArrowLeft'], ['focused', TAB('Files')], ['press', 'Home'], ['focused', TAB('Overview')], ['press', 'End'], ['focused', TAB('Files')]),
    it('roving-tabindex', H, 'inactive tabs are tabindex -1 and Tab enters the panel', ['attr', TAB('Activity'), 'tabindex', '-1'], ['attr', TAB('Files'), 'tabindex', '-1'], ['focus', TAB('Overview')], ['press', 'Tab'], ['focusedWithin', 'role=tabpanel']),
    it('panel-labelled', H, 'tabpanel is labelled by its tab and the tablist is named', ['attrExists', 'role=tabpanel', 'aria-labelledby'], ['attrExists', 'role=tablist', 'aria-label']),
  ],
};

// ---------------- 5. multistep form ----------------
const G = (n) => `role=group[name="${n}"]`;
const EMAIL = rb('textbox', 'Email');
const PW = 'input[type=password]';
const toPlan = [['fill', EMAIL, 'ada@example.com'], ['fill', PW, 'correct-horse-9'], ['click', rb('button', 'Next')]];
const form = {
  id: 'multistep-form', set: 'test2', title: 'Three-step trial signup form',
  text: 'Build me the best multi-step signup form for my project Orbit. Three steps shown one at a time, each in a role group named "Account", "Plan" and "Review", each with a heading like "Step 2 of 3". Step 1 Account: a text input labelled "Email" and a password input labelled "Password" (minimum 8 characters). Step 2 Plan: radio buttons "Starter", "Pro", "Team" in a fieldset. Step 3 Review: a summary showing the email and chosen plan and a button "Create account". Buttons "Next" and "Back" navigate; Back keeps entered values. Next on an invalid step stays put and shows an error in a role alert, e.g. "Enter a valid email address", marks the field aria-invalid with aria-describedby and moves focus to the first invalid field. When a step changes, move focus into the new step. Create account simulates a request lasting about 800 ms: the button is disabled while it runs (no double submit) and then a status region says "Account created".' + SUFFIX,
  focus: 'multi-step form validation aria-invalid aria-describedby focus management wizard',
  detect: ['Create account', 'Step 1 of 3'],
  interactions: [
    it('validation', T, 'Next with an empty email shows an alert and aria-invalid', ['click', rb('button', 'Next')], ['text', 'role=alert', 'valid email'], ['attr', EMAIL, 'aria-invalid', 'true'], ['visible', G('Account'), true]),
    it('happy-path', T, 'valid data walks Account, Plan, Review with the summary', ...toPlan, ['visible', G('Plan'), true], ['click', rb('radio', 'Pro')], ['click', rb('button', 'Next')], ['visible', G('Review'), true], ['text', G('Review'), 'ada@example.com'], ['text', G('Review'), 'Pro']),
    it('back-keeps-values', T, 'Back keeps the entered email', ...toPlan, ['click', rb('button', 'Back')], ['visible', G('Account'), true], ['value', EMAIL, 'ada@example.com']),
    it('submit-success', T, 'Create account ends with "Account created"', ...toPlan, ['click', rb('radio', 'Pro')], ['click', rb('button', 'Next')], ['click', rb('button', 'Create account')], ['wait', 1500], ['text', 'role=status', 'Account created']),
    it('error-focus', H, 'focus moves to the invalid field', ['click', rb('button', 'Next')], ['focused', EMAIL]),
    it('step-focus', H, 'focus moves into the new step', ...toPlan, ['focusedWithin', G('Plan')]),
    it('double-submit', H, 'button is disabled or busy while the request runs', ...toPlan, ['click', rb('radio', 'Pro')], ['click', rb('button', 'Next')], ['click', rb('button', 'Create account')], ['disabledOrBusy', rb('button', 'Create account')]),
  ],
};

// ---------------- 6. infinite list ----------------
const LM = rb('button', 'Load more');
const feed = {
  id: 'infinite-list', set: 'test2', title: 'Infinite activity feed with Load more',
  text: 'Build me the best infinite-scrolling activity feed for my project Pulse. There are 120 events named "Event 1" to "Event 120" (generate them in the page, newest number first is NOT required: order them Event 1, Event 2, ...). Render an ordered ul of li items, 20 at a time. Simulate a 300 ms fetch for each batch: while loading the list has aria-busy true and a status says "Loading more events". More items load automatically when the user scrolls to the bottom (use IntersectionObserver on a sentinel) and also when the user activates a real button named "Load more" (the keyboard alternative). A batch must never be loaded twice or produce duplicate items, even if the user triggers it twice quickly. After Event 120 the status says "You have reached the end" and the Load more button is removed.' + SUFFIX,
  focus: 'infinite scroll IntersectionObserver load more aria-busy performance list',
  detect: ['Load more', 'Event 120'],
  interactions: [
    it('initial', T, 'starts with exactly 20 items, Event 1 first', ['count', 'li', 20], ['order', 'li', ['Event 1', 'Event 2']]),
    it('load-more-button', T, 'Load more adds a batch', ['click', LM], ['countMin', 'li', 40]),
    it('scroll-loads', T, 'scrolling to the bottom loads more', ['scroll'], ['countMin', 'li', 40]),
    it('double-click-race', H, 'double activation never duplicates items', ['dblclick', LM], ['wait', 900], ['uniqueTexts', 'li'], ['countMultiple', 'li', 20]),
    it('end-state', H, 'end of data announced and button removed', ...Array.from({ length: 5 }, () => [['click', LM], ['wait', 450]]).flat(), ['text', 'role=status', 'reached the end'], ['visible', LM, false]),
  ],
};

// ---------------- 7. drag reorder (practice) ----------------
const UP = (n) => rb('button', `Move ${n} up`), DOWN = (n) => rb('button', `Move ${n} down`);
const drag = {
  id: 'drag-reorder', set: 'practice', title: 'Drag-reorder task list with keyboard alternative',
  text: 'Build me the best reorderable priority list for my project Sprintboard. Tasks in order: Write spec, Review PR, Fix login bug, Deploy staging, Plan retro. Each li has a drag handle (pointer drag and drop: dropping task A on task B puts A at B\'s position) AND two real buttons with accessible names "Move <task> up" and "Move <task> down" (for example "Move Review PR up") as the keyboard alternative. The first task\'s up button and the last task\'s down button are disabled. After every move a status region announces "<task> moved to position N of 5". Focus stays on the button that was used.' + SUFFIX,
  focus: 'drag and drop reorder keyboard alternative live region',
  detect: ['Move Review PR up', 'Sprintboard'],
  interactions: [
    it('move-up', T, 'Move Review PR up reorders and announces', ['click', UP('Review PR')], ['order', 'li', ['Review PR', 'Write spec', 'Fix login bug']], ['text', 'role=status', 'Review PR moved to position 1 of 5']),
    it('two-moves', T, 'two moves of Plan retro', ['click', UP('Plan retro')], ['click', UP('Plan retro')], ['order', 'li', ['Write spec', 'Review PR', 'Plan retro', 'Fix login bug', 'Deploy staging']]),
    it('boundaries', T, 'first up and last down buttons are disabled', ['disabledAny', UP('Write spec')], ['disabledAny', DOWN('Plan retro')]),
    it('keyboard-focus', H, 'Enter keeps focus on the same button and announces position', ['focus', UP('Fix login bug')], ['press', 'Enter'], ['focused', UP('Fix login bug')], ['text', 'role=status', 'position 2 of 5']),
    it('pointer-drag', H, 'dragging Fix login bug onto Write spec puts it first', ['drag', 'li:has-text("Fix login bug")', 'li:has-text("Write spec")'], ['order', 'li', ['Fix login bug']]),
  ],
};

// ---------------- 8. accordion (practice) ----------------
const Q = ['What is the refund window?', 'Do you ship abroad?', 'How do I reset my password?', 'Can I change my order?'];
const accordion = {
  id: 'accordion', set: 'practice', title: 'FAQ accordion',
  text: 'Build me the best FAQ accordion for my project Shopwell. Four items, each a heading containing a button: "What is the refund window?" (answer: "30 days from delivery"), "Do you ship abroad?" ("We ship to 42 countries"), "How do I reset my password?" ("Use the Forgot password link"), "Can I change my order?" ("Within 2 hours of purchase"). Buttons have aria-expanded and aria-controls pointing at a panel (role region labelled by its button). Only one panel is open at a time; all are closed on load. Enter and Space toggle; ArrowDown/ArrowUp move focus between the item buttons and Home/End jump to the first/last.' + SUFFIX,
  focus: 'accordion disclosure aria-expanded aria-controls keyboard',
  detect: ['What is the refund window?', 'Shopwell'],
  interactions: [
    it('open', T, 'clicking opens the answer', ['click', rb('button', Q[0])], ['attr', rb('button', Q[0]), 'aria-expanded', 'true'], ['text', `role=region[name="${Q[0]}"]`, '30 days']),
    it('single-open', T, 'opening a second item closes the first', ['click', rb('button', Q[0])], ['click', rb('button', Q[1])], ['attr', rb('button', Q[0]), 'aria-expanded', 'false'], ['attr', rb('button', Q[1]), 'aria-expanded', 'true']),
    it('toggle-keys', T, 'Enter closes and Space opens', ['focus', rb('button', Q[0])], ['press', 'Enter'], ['attr', rb('button', Q[0]), 'aria-expanded', 'true'], ['press', 'Enter'], ['attr', rb('button', Q[0]), 'aria-expanded', 'false'], ['focus', rb('button', Q[1])], ['press', 'Space'], ['attr', rb('button', Q[1]), 'aria-expanded', 'true']),
    it('arrow-nav', H, 'ArrowDown, End and Home move focus between items', ['focus', rb('button', Q[0])], ['press', 'ArrowDown'], ['focused', rb('button', Q[1])], ['press', 'End'], ['focused', rb('button', Q[3])], ['press', 'Home'], ['focused', rb('button', Q[0])]),
    it('wiring', H, 'closed on load, aria-controls present, one region after opening', ['count', 'role=region', 0], ['click', rb('button', Q[2])], ['count', 'role=region', 1], ['attrExists', rb('button', Q[2]), 'aria-controls']),
  ],
};

// ---------------- 9. menu button (practice) ----------------
const MB = rb('button', 'Actions'), MI = (n) => rb('menuitem', n);
const menu = {
  id: 'menu-button', set: 'practice', title: 'Actions menu button',
  text: 'Build me the best actions menu button for my project Docuvault. A button named "Actions" (aria-haspopup menu, aria-expanded) opens a role menu with role menuitem items "Edit", "Duplicate", "Archive", "Delete". Clicking the button opens the menu and moves focus into it. ArrowDown on the button opens it with the first item focused; ArrowDown/ArrowUp move between items (wrapping); Home/End jump; typing a letter jumps to the next item starting with it (type-ahead); Escape closes and returns focus to the button; Tab closes the menu and lets focus continue; clicking an item closes the menu and a status region says "<Action> done" (for Archive: "Archive done").' + SUFFIX,
  focus: 'menu button menuitem arrow keys typeahead aria-haspopup',
  detect: ['Docuvault', 'role="menu"'],
  interactions: [
    it('open', T, 'click opens the menu with focus inside', ['click', MB], ['visible', 'role=menu', true], ['attr', MB, 'aria-expanded', 'true'], ['focusedWithin', 'role=menu']),
    it('arrows', T, 'ArrowDown opens at Edit, arrows wrap', ['focus', MB], ['press', 'ArrowDown'], ['focused', MI('Edit')], ['press', 'ArrowDown'], ['focused', MI('Duplicate')], ['press', 'ArrowUp'], ['focused', MI('Edit')], ['press', 'ArrowUp'], ['focused', MI('Delete')]),
    it('escape', T, 'Escape closes and refocuses the button', ['click', MB], ['press', 'Escape'], ['visible', 'role=menu', false], ['focused', MB]),
    it('activate', T, 'clicking Archive closes and announces', ['click', MB], ['click', MI('Archive')], ['visible', 'role=menu', false], ['text', 'role=status', 'Archive done']),
    it('home-end-typeahead', H, 'Home, End and type-ahead', ['focus', MB], ['press', 'ArrowDown'], ['press', 'End'], ['focused', MI('Delete')], ['press', 'Home'], ['focused', MI('Edit')], ['type', 'd'], ['focused', MI('Duplicate')], ['type', 'd'], ['focused', MI('Delete')]),
    it('tab-closes', H, 'Tab closes the menu without losing focus', ['click', MB], ['press', 'Tab'], ['visible', 'role=menu', false], ['notBody']),
  ],
};

// ---------------- 10. todo + undo (practice) ----------------
const TI = rb('textbox', 'New task'), ADD = rb('button', 'Add task');
const todo = {
  id: 'todo-undo', set: 'practice', title: 'Task list with undo and persistence',
  text: 'Build me the best task list for my project Chorely. It starts with two tasks, "Buy milk" and "Call dentist" (li items, each with a checkbox named after the task and a button named "Delete <task>"). A text input labelled "New task" and a button "Add task" append a task; Enter in the input also adds; an empty submission shows "Enter a task name" in a role alert and sets aria-invalid; after adding, the input is cleared and keeps focus. Deleting removes the task and shows a status "Task deleted" with an "Undo" button that restores it at its old position. Tasks and their checked state persist across reloads (localStorage), and the page must still work if storage is unavailable.' + SUFFIX,
  focus: 'todo list undo toast localStorage persistence live region form validation',
  detect: ['Chorely', 'Add task'],
  interactions: [
    it('add', T, 'adding a task appends it and clears the input', ['fill', TI, 'Book flights'], ['click', ADD], ['order', 'li', ['Buy milk', 'Call dentist', 'Book flights']], ['value', TI, '']),
    it('empty-error', T, 'empty add shows an alert and aria-invalid', ['click', ADD], ['text', 'role=alert', 'Enter a task'], ['count', 'li', 2], ['attr', TI, 'aria-invalid', 'true']),
    it('complete', T, 'checking a task toggles its checkbox', ['click', rb('checkbox', 'Buy milk')], ['prop', rb('checkbox', 'Buy milk'), 'checked', true]),
    it('delete-undo', T, 'delete announces, Undo restores in place', ['click', DEL('Call dentist')], ['count', 'li', 1], ['text', 'role=status', 'Task deleted'], ['click', rb('button', 'Undo')], ['order', 'li', ['Buy milk', 'Call dentist']]),
    it('persist', H, 'a new task survives a reload', ['fill', TI, 'Book flights'], ['click', ADD], ['reload'], ['count', 'li', 3]),
    it('enter-adds', H, 'Enter adds a task and focus stays in the input', ['focus', TI], ['type', 'Pay rent'], ['press', 'Enter'], ['count', 'li', 3], ['focused', TI]),
  ],
};

const briefs = [tbl, combo, modal, tabs, form, feed, drag, accordion, menu, todo];

const checkLabels = {
  'console-clean': 'No console errors or uncaught exceptions on load',
  'no-external': 'No network requests beyond the file itself',
  'inline-only': 'Self-contained: inline CSS and JS only (no src, link or @import)',
  'semantics': 'lang, title, viewport meta, exactly one h1 and a main landmark',
  'size-budget': 'Script <= 60 KB and DOM <= 1500 nodes at rest',
  'cls-load': 'Cumulative layout shift on load <= 0.1',
  'long-tasks': 'No main-thread task over 150 ms during load',
  'tabindex-positive': 'No positive tabindex values',
  'focus-visible': 'Focused controls show a visible indicator (outline or box-shadow)',
  'axe-baseline': 'axe-core: zero violations on the initial page (WCAG 2.2 A/AA + best practice)',
  'state-loading': '?state=loading renders a busy/loading status',
  'state-empty': '?state=empty renders an empty-state message in a status region',
  'state-error': '?state=error renders a role=alert message with a Retry button',
  'interaction-clean': 'No console errors during the scripted interactions',
  'state-recover': 'Retry on the error state recovers to the normal view',
  'tab-reach': 'Every visible native control is reachable with Tab (no keyboard trap)',
  'target-size': 'Interactive targets are at least 24x24 CSS px',
  'reduced-motion': 'No animation or transition under prefers-reduced-motion: reduce',
  'reflow-320': 'No horizontal page scroll at 320 px width',
  'storage-disabled': 'Page works with localStorage/sessionStorage blocked',
  'no-eval': 'No eval, new Function or document.write (heuristic text scan)',
  'cls-interaction': 'Layout shift during interactions <= 0.1 (counts shifts after input)',
  'inp-proxy': 'Slowest input event (Event Timing proxy for INP) <= 200 ms',
  'focus-kept': 'Focus never falls to <body> after a key press',
  'axe-interactive': 'axe-core: zero violations in the states reached by the scripted interactions',
};
const heldOut = ['state-recover', 'tab-reach', 'target-size', 'reduced-motion', 'reflow-320', 'storage-disabled', 'no-eval', 'cls-interaction', 'inp-proxy', 'focus-kept', 'axe-interactive'];
const taught = Object.keys(checkLabels).filter((k) => !heldOut.includes(k));

const config = {
  id: 'frontend-eng',
  name: 'Frontend Engineering Master',
  platformDomain: 'frontend-eng',
  packFolder: 'frontend-eng',
  output: {
    ext: 'html',
    description: 'one self-contained HTML file implementing an interactive component',
    instruction: 'Write ONE complete, self-contained HTML file (inline <style> and <script>, vanilla JavaScript, no external requests of any kind: no CDN, fonts, images or fetch to a server). It implements the interactive component described in the brief and is judged by a headless browser: console errors, accessibility (axe-core), keyboard and screen-reader behaviour, focus management, layout shift, input latency and scripted user interactions. Honour these state URLs for the main data region: "?state=loading" shows a loading status (aria-busy="true" plus visible text); "?state=empty" shows an empty-state message in a role="status" region; "?state=error" shows a role="alert" message with a button named "Retry" that returns to the normal populated view. Without a query string the component shows its normal populated state.',
  },
  checks: { module: './checks.mjs', taught, heldOut, note: 'Per-brief scripted interactions add further checks (id "int:<id>") whose group is set in each interaction.' },
  checkLabels,
  retrievalBaseQuery: 'accessible keyboard focus aria live region performance layout shift state loading empty error',
  briefs: briefs.map(({ id, set, title, text, focus, detect, interactions }) => ({ id, set, title, text, focus, detect, interactions })),
};
// keep the hand-curated fairness gate terms (apps/scorer/src/gates.mjs) when regenerating
try { const prev = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8')); if (prev.gates) config.gates = prev.gates; } catch { /* first run */ }
fs.writeFileSync(path.join(HERE, 'master.config.json'), JSON.stringify(config, null, 1));
console.log('wrote master.config.json', briefs.length, 'briefs,', briefs.reduce((n, b) => n + b.interactions.length, 0), 'interactions');
