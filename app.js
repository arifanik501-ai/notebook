// app.js - Ultimate Task & Note Manager

document.addEventListener('DOMContentLoaded', async () => {
    try {
        await window.db.init();
        console.log("Database initialized");
        renderView('dashboard');
    } catch (e) {
        console.error("Failed to init DB", e);
    }

    window.addEventListener('db-sync', () => {
        if (typeof currentView !== 'undefined') {
            renderView(currentView);
        }
    });

    if ('Notification' in window && Notification.permission !== 'granted' && Notification.permission !== 'denied') {
        Notification.requestPermission();
    }
    setInterval(checkReminders, 30000);

    // Theme Toggle Logic
    if (localStorage.getItem('theme') === 'dark') {
        document.body.classList.add('dark-mode');
    }
    const themeToggleBtn = document.getElementById('theme-toggle-btn');
    if (themeToggleBtn) {
        themeToggleBtn.addEventListener('click', () => {
            document.body.classList.toggle('dark-mode');
            if (document.body.classList.contains('dark-mode')) {
                localStorage.setItem('theme', 'dark');
            } else {
                localStorage.setItem('theme', 'light');
            }
        });
    }

    const mobileMenuBtn = document.getElementById('mobile-menu-btn');
    const sidebar = document.querySelector('.sidebar');
    const navLinks = document.querySelectorAll('.nav-links a');
    const viewContainer = document.getElementById('view-container');
    const viewTitle = document.getElementById('view-title');
    
    const quickAddBtn = document.getElementById('quick-add-btn');
    const quickAddModal = document.getElementById('quick-add-modal');
    const closeModalBtn = document.getElementById('close-modal-btn');
    const saveEntryBtn = document.getElementById('save-entry-btn');
    const entryType = document.getElementById('entry-type');
    const noteContentGroup = document.getElementById('note-content-group');
    const taskExtraGroup = document.getElementById('task-extra-group');
    
    const cmdPalette = document.getElementById('command-palette');
    const cmdInput = document.getElementById('cmd-input');
    const cmdResults = document.getElementById('cmd-results');

    // Note Editor Modal (Dynamic Generation for Split Screen)
    const noteEditorOverlay = document.createElement('div');
    noteEditorOverlay.className = 'modal hidden';
    noteEditorOverlay.innerHTML = `
        <div class="modal-content" style="width: 95vw; max-width: 1400px; height: 90vh; display: flex; flex-direction: column;">
            <div class="modal-header" style="flex-wrap: wrap; gap: 10px;">
                <input type="text" id="editor-title" class="retro-input" style="font-size: 1.5em; flex-grow: 1; border: none; border-bottom: 2px solid var(--border-color); background: transparent; padding: 5px;">
                <input type="text" id="editor-tags" class="retro-input" placeholder="Tags (comma separated)" style="width: 200px;">
                <button id="editor-export-btn" class="btn">EXPORT .MD</button>
                <button id="editor-close-btn" class="btn btn-delete">X</button>
            </div>
            <div class="modal-body" style="flex-grow: 1; display: flex; gap: 10px; margin-top: 10px; overflow: hidden; position: relative;">
                <div style="flex: 1; display: flex; flex-direction: column;">
                    <div style="font-weight: bold; margin-bottom: 5px;">EDIT</div>
                    <textarea id="editor-textarea" class="retro-input" style="width: 100%; flex-grow: 1; resize: none; font-family: monospace;"></textarea>
                </div>
                <div style="flex: 1; display: flex; flex-direction: column; overflow: hidden;">
                    <div style="font-weight: bold; margin-bottom: 5px;">PREVIEW</div>
                    <div id="editor-preview" class="markdown-body" style="flex-grow: 1; overflow-y: auto; padding: 10px; border: 2px solid var(--border-color); background: var(--bg-color);"></div>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(noteEditorOverlay);

    const editorTitle = document.getElementById('editor-title');
    const editorTags = document.getElementById('editor-tags');
    const editorTextarea = document.getElementById('editor-textarea');
    const editorPreview = document.getElementById('editor-preview');
    const editorCloseBtn = document.getElementById('editor-close-btn');
    const editorExportBtn = document.getElementById('editor-export-btn');

    let currentEditingNoteId = null;
    let currentEditingTaskId = null;
    let autoSaveTimeout = null;
    let currentView = 'dashboard';

    // Pomodoro Globals
    const pomodoroModal = document.getElementById('pomodoro-modal');
    const pomodoroCloseBtn = document.getElementById('close-pomodoro-btn');
    const pomodoroStartBtn = document.getElementById('pomodoro-start-btn');
    const pomodoroPauseBtn = document.getElementById('pomodoro-pause-btn');
    const pomodoroResetBtn = document.getElementById('pomodoro-reset-btn');
    const pomodoroTimeDisplay = document.getElementById('pomodoro-time');
    const pomodoroStatusDisplay = document.getElementById('pomodoro-status');
    const pomodoroTaskTitle = document.getElementById('pomodoro-task-title');
    
    let pomodoroInterval;
    let pomodoroTimeLeft = 25 * 60;
    let pomodoroActiveTaskId = null;
    let pomodoroIsRunning = false;

    // Navigation
    mobileMenuBtn.addEventListener('click', () => sidebar.classList.toggle('open'));
    document.addEventListener('click', (e) => {
        if (window.innerWidth <= 768 && !sidebar.contains(e.target) && e.target !== mobileMenuBtn) sidebar.classList.remove('open');
    });

    navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            navLinks.forEach(l => l.classList.remove('active'));
            link.classList.add('active');
            currentView = link.getAttribute('data-view');
            viewTitle.textContent = link.textContent;
            if (window.innerWidth <= 768) sidebar.classList.remove('open');
            renderView(currentView);
        });
    });

    // Note Editor Logic
    async function openNoteEditor(noteId = null) {
        if (noteId) {
            const notes = await window.db.getAll('notes');
            const note = notes.find(n => n.id === noteId);
            currentEditingNoteId = noteId;
            editorTitle.value = note.title;
            editorTags.value = (note.tags || []).join(', ');
            editorTextarea.value = note.content || '';
        } else {
            currentEditingNoteId = 'id_' + Date.now();
            editorTitle.value = 'New Note';
            editorTags.value = '';
            editorTextarea.value = '';
            await window.db.add('notes', { id: currentEditingNoteId, title: 'New Note', content: '', tags: [] });
        }
        
        await updatePreview();
        noteEditorOverlay.classList.remove('hidden');
        editorTextarea.focus();
    }

    async function updatePreview() {
        const content = editorTextarea.value;
        const html = simpleMarkdown(content);
        
        // Find Backlinks
        const notes = await window.db.getAll('notes');
        const title = editorTitle.value.trim().toLowerCase();
        let backlinksHtml = '';
        if (title) {
            const backlinks = notes.filter(n => n.id !== currentEditingNoteId && n.content && n.content.toLowerCase().includes(`[[${title}]]`));
            if (backlinks.length > 0) {
                backlinksHtml = `<div style="margin-top: 30px; border-top: 2px dashed var(--border-color); padding-top: 10px;">
                    <h4>Linked Mentions</h4><ul>` + 
                    backlinks.map(b => `<li><a href="#" class="wiki-link" data-target="${escapeHTML(b.title)}">${escapeHTML(b.title)}</a></li>`).join('') +
                    `</ul></div>`;
            }
        }
        editorPreview.innerHTML = html + backlinksHtml;
    }

    function triggerAutoSave() {
        if (autoSaveTimeout) clearTimeout(autoSaveTimeout);
        autoSaveTimeout = setTimeout(saveCurrentNote, 1000);
    }

    async function saveCurrentNote() {
        if (!currentEditingNoteId) return;
        const notes = await window.db.getAll('notes');
        const note = notes.find(n => n.id === currentEditingNoteId);
        if (note) {
            note.title = editorTitle.value.trim() || 'Untitled';
            note.content = editorTextarea.value;
            note.tags = editorTags.value.split(',').map(t => t.trim()).filter(t => t);
            await window.db.update('notes', note);
            await updatePreview();
            renderView(currentView);
        }
    }

    editorTitle.addEventListener('input', triggerAutoSave);
    editorTags.addEventListener('input', triggerAutoSave);
    editorTextarea.addEventListener('input', () => {
        triggerAutoSave();
        updatePreview();
    });

    editorCloseBtn.addEventListener('click', async () => {
        await saveCurrentNote();
        noteEditorOverlay.classList.add('hidden');
        currentEditingNoteId = null;
    });

    editorExportBtn.addEventListener('click', () => {
        const text = editorTextarea.value;
        const blob = new Blob([text], { type: 'text/markdown' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = (editorTitle.value.trim() || 'note') + '.md';
        a.click();
        URL.revokeObjectURL(url);
    });

    // Quick Add Modal Logic
    quickAddBtn.addEventListener('click', () => {
        currentEditingTaskId = null;
        entryType.disabled = false;
        quickAddModal.classList.remove('hidden');
        document.getElementById('entry-title').focus();
    });

    closeModalBtn.addEventListener('click', () => {
        quickAddModal.classList.add('hidden');
        resetModal();
    });

    entryType.addEventListener('change', (e) => {
        const type = e.target.value;
        if (type === 'note') {
            quickAddModal.classList.add('hidden');
            resetModal();
            openNoteEditor();
        } else {
            taskExtraGroup.style.display = 'block';
        }
    });

    const addSubtaskBtn = document.getElementById('add-subtask-btn');
    const subtasksContainer = document.getElementById('subtasks-container');
    let currentAttachment = null;

    if (addSubtaskBtn) {
        addSubtaskBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const div = document.createElement('div');
            div.className = 'subtask-item';
            div.innerHTML = `
                <input type="checkbox" class="subtask-checkbox">
                <input type="text" class="retro-input subtask-title" placeholder="Subtask...">
                <button class="btn btn-delete-subtask" style="padding: 2px 5px;">X</button>
            `;
            div.querySelector('.btn-delete-subtask').addEventListener('click', (ev) => {
                ev.preventDefault();
                div.remove();
            });
            subtasksContainer.appendChild(div);
        });
    }

    const entryAttachment = document.getElementById('entry-attachment');
    if (entryAttachment) {
        entryAttachment.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                if (file.size > 2 * 1024 * 1024) { alert("File too large (max 2MB)."); entryAttachment.value = ''; return; }
                const reader = new FileReader();
                reader.onload = (ev) => { currentAttachment = { name: file.name, type: file.type, data: ev.target.result }; };
                reader.readAsDataURL(file);
            } else { currentAttachment = null; }
        });
    }

    saveEntryBtn.addEventListener('click', async () => {
        const title = document.getElementById('entry-title').value.trim();
        if (!title) { alert("Title is required!"); return; }

        try {
            const priority = document.getElementById('entry-priority').value;
            const duration = document.getElementById('entry-duration').value;
            const description = document.getElementById('entry-task-desc') ? document.getElementById('entry-task-desc').value : '';
            const recurrence = document.getElementById('entry-recurrence') ? document.getElementById('entry-recurrence').value : 'none';
            const dueDate = document.getElementById('entry-due-date').value;
            const tagsRaw = document.getElementById('entry-tags').value;
            const tags = tagsRaw.split(',').map(t => t.trim()).filter(t => t);
            
            const color = document.getElementById('entry-color') ? document.getElementById('entry-color').value : 'default';
            const reminderOffset = document.getElementById('entry-reminder-offset') ? parseInt(document.getElementById('entry-reminder-offset').value) : 0;
            const subtasks = [];
            if (document.getElementById('subtasks-container')) {
                document.getElementById('subtasks-container').querySelectorAll('.subtask-item').forEach(item => {
                    const stTitle = item.querySelector('.subtask-title').value.trim();
                    const stDone = item.querySelector('.subtask-checkbox').checked;
                    if (stTitle) subtasks.push({ title: stTitle, done: stDone });
                });
            }
            
            if (currentEditingTaskId) {
                const tasks = await window.db.getAll('tasks');
                const task = tasks.find(t => t.id === currentEditingTaskId);
                if (task) {
                    task.title = title;
                    task.priority = priority;
                    task.duration = duration;
                    task.description = description;
                    task.recurrence = recurrence;
                    if (task.dueDate !== dueDate || task.reminderOffset !== reminderOffset) task.notified = false;
                    task.dueDate = dueDate;
                    task.tags = tags;
                    task.color = color;
                    task.reminderOffset = reminderOffset;
                    task.subtasks = subtasks;
                    if (currentAttachment) task.attachment = currentAttachment;
                    await window.db.update('tasks', task);
                }
            } else {
                const tasks = await window.db.getAll('tasks');
                const order = tasks.length > 0 ? Math.max(...tasks.map(t => t.order || 0)) + 1 : 0;

                await window.db.add('tasks', {
                    id: 'id_' + Date.now(), 
                    title, 
                    description,
                    status: 'todo', 
                    priority, 
                    duration, 
                    dueDate,
                    notified: false,
                    recurrence,
                    tags,
                    color,
                    reminderOffset,
                    subtasks,
                    attachment: currentAttachment,
                    pomodorosCompleted: 0,
                    order
                });
            }

            quickAddModal.classList.add('hidden');
            resetModal();
            renderView(currentView);
        } catch (e) {
            console.error("Save error", e);
            alert("Failed to save task.");
        }
    });

    function resetModal() {
        currentEditingTaskId = null;
        currentAttachment = null;
        entryType.disabled = false;
        document.getElementById('entry-title').value = '';
        if(document.getElementById('entry-duration')) document.getElementById('entry-duration').value = '';
        if(document.getElementById('entry-priority')) document.getElementById('entry-priority').value = 'none';
        if(document.getElementById('entry-task-desc')) document.getElementById('entry-task-desc').value = '';
        if(document.getElementById('entry-recurrence')) document.getElementById('entry-recurrence').value = 'none';
        if(document.getElementById('entry-due-date')) document.getElementById('entry-due-date').value = '';
        if(document.getElementById('entry-tags')) document.getElementById('entry-tags').value = '';
        if(document.getElementById('entry-color')) document.getElementById('entry-color').value = 'default';
        if(document.getElementById('entry-reminder-offset')) document.getElementById('entry-reminder-offset').value = '0';
        if(document.getElementById('entry-attachment')) document.getElementById('entry-attachment').value = '';
        if(document.getElementById('subtasks-container')) document.getElementById('subtasks-container').innerHTML = '';
        entryType.value = 'task';
    }

    // Command Palette & Keyboard Workflow
    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
            e.preventDefault();
            cmdPalette.classList.remove('hidden');
            cmdInput.value = '';
            cmdResults.innerHTML = '';
            cmdInput.focus();
            return;
        }

        if (e.key === 'Escape') {
            if (!cmdPalette.classList.contains('hidden')) cmdPalette.classList.add('hidden');
            if (!quickAddModal.classList.contains('hidden')) quickAddModal.classList.add('hidden');
            if (!noteEditorOverlay.classList.contains('hidden')) {
                saveCurrentNote();
                noteEditorOverlay.classList.add('hidden');
            }
            if (document.activeElement) document.activeElement.blur();
        }

        if (document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
            if (e.key === 'j') window.scrollBy({ top: 100, behavior: 'smooth' });
            else if (e.key === 'k') window.scrollBy({ top: -100, behavior: 'smooth' });
            else if (e.key === '/') { e.preventDefault(); cmdPalette.classList.remove('hidden'); cmdInput.value = ''; cmdInput.focus(); }
            else if (e.key === 'n') { e.preventDefault(); openNoteEditor(); }
            else if (e.key === 't') { e.preventDefault(); quickAddBtn.click(); }
        }
    });

    cmdPalette.addEventListener('click', (e) => { if (e.target === cmdPalette) cmdPalette.classList.add('hidden'); });

    cmdInput.addEventListener('input', async (e) => {
        const query = e.target.value.toLowerCase();
        if (!query) { cmdResults.innerHTML = ''; return; }

        const fuzzyMatch = (str, pattern) => {
            let i = 0, j = 0;
            while (i < str.length && j < pattern.length) {
                if (str[i].toLowerCase() === pattern[j]) j++;
                i++;
            }
            return j === pattern.length;
        };

        let resultsHtml = '';
        const commands = ['Dashboard', 'Tasks', 'Notes', 'History'];
        commands.forEach(cmd => {
            if (fuzzyMatch(cmd, query)) {
                resultsHtml += `<div class="item-card cmd-item" data-action="nav" data-target="${cmd.toLowerCase()}" style="cursor: pointer; font-weight: bold;">> Go to: ${cmd}</div>`;
            }
        });

        const tasks = await window.db.getAll('tasks');
        tasks.forEach(t => {
            if (fuzzyMatch(t.title, query)) resultsHtml += `<div class="item-card cmd-item" style="cursor: pointer; font-size: 0.9em;">[Task] ${escapeHTML(t.title)}</div>`;
        });

        const notes = await window.db.getAll('notes');
        notes.forEach(n => {
            if (fuzzyMatch(n.title, query)) resultsHtml += `<div class="item-card cmd-item" data-action="note" data-target="${n.id}" style="cursor: pointer; font-size: 0.9em;">[Note] ${escapeHTML(n.title)}</div>`;
        });

        cmdResults.innerHTML = resultsHtml || '<div style="padding:10px;">No results found.</div>';

        document.querySelectorAll('.cmd-item').forEach(item => {
            item.addEventListener('click', (ev) => {
                const targetEl = ev.currentTarget;
                const action = targetEl.getAttribute('data-action');
                const target = targetEl.getAttribute('data-target');
                cmdPalette.classList.add('hidden');
                
                if (action === 'nav') navLinks.forEach(l => { if(l.getAttribute('data-view') === target) l.click(); });
                else if (action === 'note') openNoteEditor(target);
            });
        });
    });

    // Pomodoro Timer Logic
    function updatePomodoroDisplay() {
        const m = Math.floor(pomodoroTimeLeft / 60).toString().padStart(2, '0');
        const s = (pomodoroTimeLeft % 60).toString().padStart(2, '0');
        pomodoroTimeDisplay.textContent = `${m}:${s}`;
    }

    if (pomodoroCloseBtn) {
        pomodoroCloseBtn.addEventListener('click', () => {
            pomodoroModal.classList.add('hidden');
            clearInterval(pomodoroInterval);
            pomodoroIsRunning = false;
        });

        pomodoroStartBtn.addEventListener('click', () => {
            if (pomodoroIsRunning) return;
            pomodoroIsRunning = true;
            pomodoroStatusDisplay.textContent = "Focusing...";
            pomodoroInterval = setInterval(async () => {
                pomodoroTimeLeft--;
                updatePomodoroDisplay();
                if (pomodoroTimeLeft <= 0) {
                    clearInterval(pomodoroInterval);
                    pomodoroIsRunning = false;
                    pomodoroStatusDisplay.textContent = "Session Complete! Take a break.";
                    if (pomodoroActiveTaskId) {
                        const tasks = await window.db.getAll('tasks');
                        const task = tasks.find(t => t.id === pomodoroActiveTaskId);
                        if (task) {
                            task.pomodorosCompleted = (task.pomodorosCompleted || 0) + 1;
                            await window.db.update('tasks', task);
                            renderView(currentView);
                        }
                    }
                    if ('Notification' in window && Notification.permission === 'granted') {
                        new Notification('Pomodoro Complete!', { body: 'Great focus! Time for a 5 minute break.', icon: '/icon.png' });
                    }
                    pomodoroTimeLeft = 5 * 60; // Next is break
                    updatePomodoroDisplay();
                }
            }, 1000);
        });

        pomodoroPauseBtn.addEventListener('click', () => {
            clearInterval(pomodoroInterval);
            pomodoroIsRunning = false;
            pomodoroStatusDisplay.textContent = "Paused";
        });

        pomodoroResetBtn.addEventListener('click', () => {
            clearInterval(pomodoroInterval);
            pomodoroIsRunning = false;
            pomodoroTimeLeft = 25 * 60;
            updatePomodoroDisplay();
            pomodoroStatusDisplay.textContent = "Ready to focus!";
        });
    }

    // View Rendering
    async function renderView(view) {
        viewContainer.innerHTML = '<div class="empty-state">Loading...</div>';
        
        try {
            if (view === 'dashboard') {
                let tasks = await window.db.getAll('tasks');
                tasks.sort((a,b) => (a.order || 0) - (b.order || 0));
                const notes = await window.db.getAll('notes');
                
                const activeTasks = tasks.filter(t => t.status !== 'done' && t.status !== 'history').slice(0, 10);
                const recentNotes = notes.slice(0, 10);

                viewContainer.innerHTML = `
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px;">
                        <div class="widget" id="dashboard-tasks" style="min-height: 200px;">
                            <h3>Active Tasks</h3>
                            ${renderTaskList(activeTasks)}
                        </div>
                        <div class="widget">
                            <h3>Recent Notes</h3>
                            ${renderNoteList(recentNotes)}
                        </div>
                    </div>
                `;
            } 
            else if (view === 'tasks') {
                let tasks = await window.db.getAll('tasks');
                tasks = tasks.filter(t => t.status !== 'history');
                tasks.sort((a,b) => (a.order || 0) - (b.order || 0));
                
                viewContainer.innerHTML = `
                    <div style="margin-bottom: 20px; display: flex; gap: 10px;">
                        <input type="text" id="task-filter-input" class="retro-input" placeholder="Filter tasks by text or tag..." style="flex-grow: 1;">
                        <select id="task-status-filter" class="retro-input">
                            <option value="all">All Statuses</option>
                            <option value="todo">To Do</option>
                            <option value="in_progress">In Progress</option>
                            <option value="done">Done</option>
                        </select>
                    </div>
                    <div id="tasks-container" style="min-height: 200px;">
                        ${renderTaskList(tasks)}
                    </div>
                `;

                const filterInput = document.getElementById('task-filter-input');
                const statusFilter = document.getElementById('task-status-filter');
                const container = document.getElementById('tasks-container');

                const applyFilters = () => {
                    const q = filterInput.value.toLowerCase();
                    const s = statusFilter.value;
                    const filtered = tasks.filter(t => {
                        const matchesText = t.title.toLowerCase().includes(q) || (t.tags && t.tags.some(tag => tag.toLowerCase().includes(q)));
                        const matchesStatus = s === 'all' || t.status === s;
                        return matchesText && matchesStatus;
                    });
                    container.innerHTML = renderTaskList(filtered);
                    attachItemEventListeners();
                };

                filterInput.addEventListener('input', applyFilters);
                statusFilter.addEventListener('change', applyFilters);
            }
            else if (view === 'notes') {
                const notes = await window.db.getAll('notes');
                viewContainer.innerHTML = `
                    <div style="margin-bottom: 20px;">
                        <input type="text" id="note-filter-input" class="retro-input" placeholder="Filter notes by text or tag..." style="width: 100%;">
                    </div>
                    <div id="notes-container" class="dashboard-grid">
                        ${renderNoteList(notes)}
                    </div>
                `;

                const filterInput = document.getElementById('note-filter-input');
                const container = document.getElementById('notes-container');
                filterInput.addEventListener('input', () => {
                    const q = filterInput.value.toLowerCase();
                    const filtered = notes.filter(n => n.title.toLowerCase().includes(q) || (n.tags && n.tags.some(tag => tag.toLowerCase().includes(q))));
                    container.innerHTML = renderNoteList(filtered);
                    attachItemEventListeners();
                });
            }
            else if (view === 'history') {
                let tasks = await window.db.getAll('tasks');
                tasks = tasks.filter(t => t.status === 'history');
                
                viewContainer.innerHTML = `
                    <div style="margin-bottom: 20px;">
                        <h3>History (Completed / Archived Tasks)</h3>
                    </div>
                    <div id="history-container" style="min-height: 200px;">
                        ${renderTaskList(tasks)}
                    </div>
                `;
            }

            attachItemEventListeners();
        } catch(e) {
            console.error(e);
            viewContainer.innerHTML = `<div class="empty-state">Error loading view.</div>`;
        }
    }

    function renderTaskList(tasks) {
        if (tasks.length === 0) return `<div class="empty-state">No tasks found.</div>`;
        return tasks.map(task => {
            const isDone = task.status === 'done';
            const statusDisplay = task.status === 'in_progress' ? 'IN PROGRESS' : (task.status === 'done' ? 'DONE' : 'TO DO');
            const statusBtnClass = task.status === 'in_progress' ? 'btn-status-inprogress' : (task.status === 'done' ? 'btn-status-done' : 'btn-status-todo');
            const priorityClass = task.priority && task.priority !== 'none' ? `priority-${task.priority}` : '';
            const tagsHtml = (task.tags || []).map(t => `<span class="tag">#${escapeHTML(t)}</span>`).join(' ');
            
            let overdueHtml = '';
            if (task.dueDate && !isDone && task.status !== 'history') {
                const due = new Date(task.dueDate);
                const today = new Date();
                if (due < today) overdueHtml = `<span class="tag" style="background:var(--text-color);color:var(--bg-color);border:1px solid var(--bg-color);">OVERDUE</span>`;
            }

            const descHtml = task.description ? `<div class="markdown-body" style="font-size: 0.8em; margin-top: 10px; color:var(--dim-text);">${simpleMarkdown(task.description)}</div>` : '';
            const recurHtml = task.recurrence && task.recurrence !== 'none' ? `<span class="tag">↻ ${task.recurrence}</span>` : '';

            const colorClass = task.color && task.color !== 'default' ? `task-color-${task.color}` : '';

            let subtasksHtml = '';
            if (task.subtasks && task.subtasks.length > 0) {
                subtasksHtml = '<div style="margin-top: 10px;">' + task.subtasks.map((st, i) => `
                    <div style="display: flex; align-items: center; gap: 5px; font-size: 0.9em; margin-bottom: 2px;">
                        <input type="checkbox" class="inline-subtask-cb" data-task-id="${task.id}" data-index="${i}" ${st.done ? 'checked' : ''}>
                        <span style="${st.done ? 'text-decoration:line-through; opacity:0.6;' : ''}">${escapeHTML(st.title)}</span>
                    </div>
                `).join('') + '</div>';
            }

            let attachmentHtml = '';
            if (task.attachment) {
                if (task.attachment.type && task.attachment.type.startsWith('image/')) {
                    attachmentHtml = `<div><img src="${task.attachment.data}" class="attachment-thumbnail" alt="attachment"></div>`;
                } else {
                    attachmentHtml = `<div><a href="${task.attachment.data}" download="${task.attachment.name}" class="attachment-link">📎 ${escapeHTML(task.attachment.name)}</a></div>`;
                }
            }

            const pomodoroHtml = `<button class="pomodoro-btn" data-task-id="${task.id}" title="Start Pomodoro">🍅</button> <span style="font-size:0.8em;">x ${task.pomodorosCompleted || 0}</span>`;

            return `
            <div class="item-card task-card ${isDone ? 'completed' : ''} ${priorityClass} ${colorClass}" data-id="${task.id}" data-type="task" style="position: relative; cursor: grab;" draggable="true">
                <div style="display: flex; flex-direction: column; gap: 5px; margin-right: 15px;">
                    <button class="btn btn-status-toggle ${statusBtnClass}" style="font-size: 0.7em; padding: 2px 5px; width: 80px;">${statusDisplay}</button>
                </div>
                <div class="item-content" style="flex-grow: 1;">
                    <div class="item-title">${escapeHTML(task.title)}</div>
                    <div class="item-meta" style="margin-top: 5px; align-items: center;">
                        ${task.priority && task.priority !== 'none' ? `<span class="tag">P: ${task.priority}</span>` : ''}
                        ${task.duration ? `<span class="tag">${task.duration}m</span>` : ''}
                        ${task.dueDate ? `<span>Due: ${formatDate(task.dueDate, true)}</span>` : ''}
                        ${recurHtml}
                        ${overdueHtml}
                        ${tagsHtml}
                        <span style="margin-left:auto; display:flex; align-items:center; gap:5px;">${pomodoroHtml}</span>
                    </div>
                    ${descHtml}
                    ${subtasksHtml}
                    ${attachmentHtml}
                </div>
                <button class="btn btn-delete" style="position: absolute; top: 10px; right: 10px;">X</button>
            </div>
            `;
        }).join('');
    }

    function renderNoteList(notes) {
        if (notes.length === 0) return `<div class="empty-state">No notes found.</div>`;
        return notes.map(note => {
            const tagsHtml = (note.tags || []).map(t => `<span class="tag">#${escapeHTML(t)}</span>`).join(' ');
            const snippet = note.content ? simpleMarkdown(note.content.substring(0, 100) + '...') : '<span style="font-style:italic">Empty note</span>';

            return `
            <div class="item-card note-card" data-id="${note.id}" data-type="note" style="cursor: pointer; position: relative;">
                <div class="item-content" style="flex-grow:1;">
                    <div class="item-title">${escapeHTML(note.title)}</div>
                    <div class="item-meta" style="margin-bottom: 5px;">
                        ${tagsHtml}
                        <span>${formatDate(note.createdAt, false)}</span>
                    </div>
                    <div class="markdown-body" style="font-size: 0.8em; color: var(--dim-text);">
                        ${snippet}
                    </div>
                </div>
                <button class="btn btn-delete" style="position: absolute; top: 10px; right: 10px; z-index: 10;">X</button>
            </div>
            `;
        }).join('');
    }

    let draggedTaskId = null;

    function attachItemEventListeners() {
        // Status toggle for tasks
        document.querySelectorAll('.btn-status-toggle').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const card = e.target.closest('.item-card');
                const id = card.getAttribute('data-id');
                const tasks = await window.db.getAll('tasks');
                const task = tasks.find(t => t.id === id);
                if (task) {
                    const wasDone = task.status === 'done';
                    if (task.status === 'todo') task.status = 'in_progress';
                    else if (task.status === 'in_progress') task.status = 'done';
                    else task.status = 'todo';
                    
                    await window.db.update('tasks', task);

                    // Recurrence Logic: if marked done and it recurs, clone it
                    if (task.status === 'done' && !wasDone && task.recurrence && task.recurrence !== 'none') {
                        let nextDate = new Date();
                        if (task.dueDate) nextDate = new Date(task.dueDate);
                        
                        if (task.recurrence === 'daily') nextDate.setDate(nextDate.getDate() + 1);
                        else if (task.recurrence === 'weekly') nextDate.setDate(nextDate.getDate() + 7);
                        else if (task.recurrence === 'monthly') nextDate.setMonth(nextDate.getMonth() + 1);

                        await window.db.add('tasks', {
                            id: 'id_' + Date.now(),
                            title: task.title,
                            description: task.description,
                            status: 'todo',
                            priority: task.priority,
                            duration: task.duration,
                            dueDate: nextDate.toISOString().split('T')[0],
                            recurrence: task.recurrence,
                            tags: task.tags,
                            order: task.order + 1
                        });
                    }

                    renderView(currentView);
                }
            });
        });

        // Delete buttons / History buttons
        document.querySelectorAll('.btn-delete').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const card = e.target.closest('.item-card');
                if(!card) return;
                const id = card.getAttribute('data-id');
                const type = card.getAttribute('data-type');
                
                if (type === 'task') {
                    const tasks = await window.db.getAll('tasks');
                    const task = tasks.find(t => t.id === id);
                    if (task && task.status !== 'history') {
                        task.status = 'history';
                        await window.db.update('tasks', task);
                        renderView(currentView);
                    } else if (task && task.status === 'history') {
                        if(!confirm("Permanently delete this task?")) return;
                        await window.db.delete('tasks', id);
                        renderView(currentView);
                    }
                } else {
                    if(!confirm("Delete this item?")) return;
                    await window.db.delete(type + 's', id);
                    renderView(currentView);
                }
            });
        });

        // Inline subtasks
        document.querySelectorAll('.inline-subtask-cb').forEach(cb => {
            cb.addEventListener('change', async (e) => {
                e.stopPropagation();
                const taskId = cb.getAttribute('data-task-id');
                const idx = parseInt(cb.getAttribute('data-index'));
                const tasks = await window.db.getAll('tasks');
                const task = tasks.find(t => t.id === taskId);
                if (task && task.subtasks) {
                    task.subtasks[idx].done = cb.checked;
                    await window.db.update('tasks', task);
                    renderView(currentView);
                }
            });
            cb.addEventListener('click', e => e.stopPropagation());
        });

        // Pomodoro buttons
        document.querySelectorAll('.pomodoro-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const taskId = btn.getAttribute('data-task-id');
                const tasks = await window.db.getAll('tasks');
                const task = tasks.find(t => t.id === taskId);
                if (task) {
                    pomodoroActiveTaskId = task.id;
                    if (pomodoroTaskTitle) pomodoroTaskTitle.textContent = task.title;
                    pomodoroTimeLeft = 25 * 60;
                    pomodoroIsRunning = false;
                    clearInterval(pomodoroInterval);
                    updatePomodoroDisplay();
                    if (pomodoroStatusDisplay) pomodoroStatusDisplay.textContent = "Ready to focus!";
                    if (pomodoroModal) pomodoroModal.classList.remove('hidden');
                }
            });
        });

        // Note card click
        document.querySelectorAll('.note-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (e.target.classList.contains('btn-delete')) return;
                const id = card.getAttribute('data-id');
                openNoteEditor(id);
            });
        });

        // Wiki links
        document.querySelectorAll('.wiki-link').forEach(link => {
            link.addEventListener('click', async (e) => {
                e.preventDefault(); e.stopPropagation();
                const targetTitle = e.target.getAttribute('data-target');
                const notes = await window.db.getAll('notes');
                const targetNote = notes.find(n => n.title.toLowerCase() === targetTitle.toLowerCase());
                if (targetNote) {
                    openNoteEditor(targetNote.id);
                } else {
                    alert(`Note "${targetTitle}" not found.`);
                }
            });
        });

        // Drag and Drop reordering for tasks + Edit Task on Click
        document.querySelectorAll('.task-card').forEach(card => {
            card.addEventListener('click', async (e) => {
                if (e.target.closest('.btn-delete') || e.target.closest('.btn-status-toggle') || e.target.closest('.inline-subtask-cb') || e.target.closest('.pomodoro-btn') || e.target.closest('.attachment-link') || e.target.closest('.attachment-thumbnail')) return;
                
                const id = card.getAttribute('data-id');
                const tasks = await window.db.getAll('tasks');
                const task = tasks.find(t => t.id === id);
                if (task) {
                    currentEditingTaskId = task.id;
                    entryType.value = 'task';
                    entryType.disabled = true;
                    taskExtraGroup.style.display = 'block';
                    
                    document.getElementById('entry-title').value = task.title || '';
                    if (document.getElementById('entry-priority')) document.getElementById('entry-priority').value = task.priority || 'none';
                    if (document.getElementById('entry-duration')) document.getElementById('entry-duration').value = task.duration || '';
                    if (document.getElementById('entry-task-desc')) document.getElementById('entry-task-desc').value = task.description || '';
                    if (document.getElementById('entry-recurrence')) document.getElementById('entry-recurrence').value = task.recurrence || 'none';
                    if (document.getElementById('entry-due-date')) document.getElementById('entry-due-date').value = task.dueDate || '';
                    if (document.getElementById('entry-tags')) document.getElementById('entry-tags').value = (task.tags || []).join(', ');
                    if (document.getElementById('entry-color')) document.getElementById('entry-color').value = task.color || 'default';
                    if (document.getElementById('entry-reminder-offset')) document.getElementById('entry-reminder-offset').value = task.reminderOffset || '0';
                    
                    const subtasksContainer = document.getElementById('subtasks-container');
                    if (subtasksContainer) {
                        subtasksContainer.innerHTML = '';
                        (task.subtasks || []).forEach(st => {
                            const div = document.createElement('div');
                            div.className = 'subtask-item';
                            div.innerHTML = `
                                <input type="checkbox" class="subtask-checkbox" ${st.done ? 'checked' : ''}>
                                <input type="text" class="retro-input subtask-title" value="${escapeHTML(st.title)}">
                                <button class="btn btn-delete-subtask" style="padding: 2px 5px;">X</button>
                            `;
                            div.querySelector('.btn-delete-subtask').addEventListener('click', (ev) => { ev.preventDefault(); div.remove(); });
                            subtasksContainer.appendChild(div);
                        });
                    }

                    currentAttachment = task.attachment || null;
                    if (document.getElementById('entry-attachment')) document.getElementById('entry-attachment').value = '';
                    
                    quickAddModal.classList.remove('hidden');
                }
            });

            card.addEventListener('dragstart', (e) => {
                draggedTaskId = card.getAttribute('data-id');
                card.style.opacity = '0.5';
            });
            card.addEventListener('dragend', (e) => {
                card.style.opacity = '1';
                draggedTaskId = null;
            });
            card.addEventListener('dragover', (e) => {
                e.preventDefault();
            });
            card.addEventListener('drop', async (e) => {
                e.preventDefault();
                const dropTargetId = card.getAttribute('data-id');
                if (draggedTaskId && draggedTaskId !== dropTargetId) {
                    const tasks = await window.db.getAll('tasks');
                    const draggedTask = tasks.find(t => t.id === draggedTaskId);
                    const targetTask = tasks.find(t => t.id === dropTargetId);
                    if(draggedTask && targetTask) {
                        // Swap order values
                        const tempOrder = draggedTask.order || 0;
                        draggedTask.order = targetTask.order || 0;
                        targetTask.order = tempOrder;
                        
                        await window.db.update('tasks', draggedTask);
                        await window.db.update('tasks', targetTask);
                        renderView(currentView);
                    }
                }
            });
        });
    }

    // --- Utility ---
    function formatDate(dateStr, includeTime = false) {
        if (!dateStr) return '';
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return '';
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        let str = `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
        if (includeTime) {
            let h = d.getHours();
            const ampm = h >= 12 ? 'PM' : 'AM';
            h = h % 12 || 12;
            const m = d.getMinutes().toString().padStart(2, '0');
            str += `, ${h}:${m} ${ampm}`;
        }
        return str;
    }

    function escapeHTML(str) {
        if (!str) return '';
        return str.replace(/[&<>'"]/g, 
            tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
        );
    }

    function simpleMarkdown(text) {
        if (!text) return '';
        let html = escapeHTML(text);
        
        if (html.includes('[TOC]')) {
            let toc = '<ul>';
            const headers = [...html.matchAll(/^(#{1,3})\s+(.*)$/gm)];
            headers.forEach(h => {
                const level = h[1].length;
                const title = h[2];
                toc += `<li style="margin-left: ${(level-1)*15}px;">- ${title}</li>`;
            });
            toc += '</ul>';
            html = html.replace('[TOC]', `<div style="border: 1px dashed var(--border-color); padding: 10px; margin-bottom: 10px;"><strong>Table of Contents</strong><br>${toc}</div>`);
        }

        html = html.replace(/\`\`\`([\s\S]*?)\`\`\`/g, '<pre><code>$1</code></pre>');
        html = html.replace(/\`(.*?)\`/g, '<code>$1</code>');
        html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');
        html = html.replace(/\[\[(.*?)\]\]/g, '<a href="#" class="wiki-link" data-target="$1">$1</a>');
        
        // Inline tasks parsing
        html = html.replace(/-\s+\[ \]\s+(.*)/g, '<div style="display:flex; align-items:center; gap:5px;"><input type="checkbox" disabled> <span>$1</span></div>');
        html = html.replace(/-\s+\[x\]\s+(.*)/g, '<div style="display:flex; align-items:center; gap:5px;"><input type="checkbox" disabled checked> <span style="text-decoration:line-through; opacity:0.6">$1</span></div>');

        const lines = html.split('\n');
        let inList = false;
        const processedLines = lines.map(line => {
            if (line.trim().startsWith('- ') && !line.includes('<input type="checkbox"')) {
                const item = `<li>${line.trim().substring(2)}</li>`;
                if (!inList) { inList = true; return `<ul>${item}`; }
                return item;
            } else {
                let res = line;
                if (inList) { inList = false; res = `</ul>${res}`; }
                if (res.startsWith('### ')) return `<h5>${res.substring(4)}</h5>`;
                if (res.startsWith('## ')) return `<h4>${res.substring(3)}</h4>`;
                if (res.startsWith('# ')) return `<h3>${res.substring(2)}</h3>`;
                return res ? `<p>${res}</p>` : '';
            }
        });
        if (inList) processedLines.push('</ul>');
        return processedLines.join('');
    }

    async function checkReminders() {
        if ('Notification' in window && Notification.permission === 'granted') {
            const tasks = await window.db.getAll('tasks');
            const now = new Date();
            for (const task of tasks) {
                if (task.dueDate && task.status !== 'done' && task.status !== 'history' && !task.notified) {
                    const dueTime = new Date(task.dueDate);
                    const offsetMs = (task.reminderOffset || 0) * 60 * 1000;
                    const triggerTime = new Date(dueTime.getTime() - offsetMs);
                    
                    if (now >= triggerTime) {
                        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
                            navigator.serviceWorker.ready.then(registration => {
                                registration.showNotification('Reminder: ' + task.title, {
                                    body: task.description || 'Task is due soon!',
                                    icon: '/icon.png'
                                });
                            });
                        } else {
                            new Notification('Reminder: ' + task.title, {
                                body: task.description || 'Task is due soon!',
                                icon: '/icon.png'
                            });
                        }
                        task.notified = true;
                        await window.db.update('tasks', task);
                    }
                }
            }
        }
    }

});
