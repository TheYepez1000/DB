/**
 * DETECTIVE DIVISION // OPERATIONAL MODULES (K9-PORTED SYSTEMS)
 * 1. Estado de Servicio en Vivo (🟢 En servicio / 🔴 10-10) + Historial y Horas CSV
 * 2. Centro de Notificaciones Táctico en Topbar
 * 3. Configuración Webhook Discord & Respaldo JSON en Jefatura
 * 4. Subida Local de Imágenes (FileReader + Compresión Canvas)
 * 5. Herramientas extra de Auditoría y Normativa
 */
(function () {
  'use strict';

  const STORAGE = {
    ACTIVE_DUTY:   'dd_active_patrols',
    DUTY_SESSIONS: 'dd_patrol_sessions',
    NOTIF_STATE:   'dd_notif_state_v1'
  };

  function esc(str) {
    if (typeof escapeHtml === 'function') return escapeHtml(str);
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function formatDuration(ms) {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const hours   = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
  }
  window.formatDutyDuration = formatDuration;

  // =========================================================================
  // 1. ESTADO DE SERVICIO EN VIVO (10-8 / 10-10) & CONTROL DE HORAS
  // =========================================================================

  let _dutyChannel = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      _dutyChannel = new BroadcastChannel('dd-duty-sync');
      _dutyChannel.onmessage = () => {
        renderDutyHudSwitch();
        renderHomeLiveDutyWidget();
        renderJefaturaDutyTab();
      };
    }
  } catch (e) {}

  function broadcastDutySync() {
    try { if (_dutyChannel) _dutyChannel.postMessage({ ts: Date.now() }); } catch (e) {}
  }

  function getActiveDutyShifts() {
    try {
      const list = JSON.parse(localStorage.getItem(STORAGE.ACTIVE_DUTY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function saveActiveDutyShifts(list) {
    try { localStorage.setItem(STORAGE.ACTIVE_DUTY, JSON.stringify(list)); } catch (e) {}
    broadcastDutySync();
  }

  function getDutySessions() {
    try {
      const list = JSON.parse(localStorage.getItem(STORAGE.DUTY_SESSIONS) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function saveDutySessions(list) {
    try { localStorage.setItem(STORAGE.DUTY_SESSIONS, JSON.stringify(list)); } catch (e) {}
    broadcastDutySync();
  }

  function getAgentTotalHours(agentId) {
    const sessions = getDutySessions().filter(s => s.agentId === agentId);
    const totalMinutes = sessions.reduce((acc, s) => acc + (Number(s.durationMinutes) || 0), 0);
    return {
      sessionsCount: sessions.length,
      totalMinutes,
      hoursDecimal: Math.round((totalMinutes / 60) * 10) / 10
    };
  }

  function getCurrentUserSafe() {
    const raw = (typeof currentDiscordUser !== 'undefined' && currentDiscordUser) ? currentDiscordUser : null;
    if (!raw) return null;
    const id = raw.id || raw.userId || raw.discordId || raw.tag || raw.username;
    const division = raw.division || (raw.rosterAgent && raw.rosterAgent.division) || 'División General';
    const status = raw.status || (raw.rosterAgent && raw.rosterAgent.status) || 'Activo';
    return { ...raw, id, division, status };
  }

  function openModalSafe(modalId) {
    if (typeof window.openModal === 'function') {
      window.openModal(modalId);
      return;
    }
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.remove('hidden');
      if (window.lucide) window.lucide.createIcons();
    }
  }

  function closeModalSafe(modalId) {
    if (typeof window.closeModal === 'function') {
      window.closeModal(modalId);
      return;
    }
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.add('hidden');
  }

  function renderDutyHudSwitch() {
    const wrap = document.getElementById('dd-duty-hud-wrapper');
    if (!wrap) return;
    const user = getCurrentUserSafe();

    if (!user) {
      wrap.innerHTML = `
        <button type="button" onclick="openDiscordAuthModal()" title="Inicia sesión para activar servicio 10-8"
          class="px-2.5 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-white font-conthrax text-[11px] flex items-center gap-1.5 transition-colors">
          <span class="w-2 h-2 rounded-full bg-red-500"></span>
          <span class="hidden lg:inline">10-10</span>
        </button>`;
      return;
    }

    const active = getActiveDutyShifts().find(s => s.agentId === user.id);
    if (active) {
      const elapsed = Date.now() - active.startTime;
      wrap.innerHTML = `
        <button type="button" onclick="toggleDetectiveDutyStatus()" title="En servicio en ${esc(active.sector)}. Clic para registrar 10-10."
          class="px-2.5 py-1.5 rounded-lg bg-emerald-950/80 hover:bg-emerald-900/80 border border-emerald-500/60 text-emerald-300 font-conthrax text-[11px] font-bold flex items-center gap-1.5 shadow-lg shadow-emerald-950/50 transition-all">
          <span class="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
          <span class="hidden xl:inline">En servicio</span>
          <span id="dd-duty-live-timer" class="font-mono text-white bg-black/40 px-1.5 py-0.5 rounded text-[10px]">${formatDuration(elapsed)}</span>
        </button>`;
    } else {
      wrap.innerHTML = `
        <button type="button" onclick="toggleDetectiveDutyStatus()" title="Fuera de servicio (10-10). Clic para entrar en servicio 10-8."
          class="px-2.5 py-1.5 rounded-lg bg-red-950/60 hover:bg-red-900/60 border border-red-500/40 text-red-300 font-conthrax text-[11px] font-bold flex items-center gap-1.5 transition-all">
          <span class="w-2 h-2 rounded-full bg-red-500"></span>
          <span>10-10</span>
        </button>`;
    }
  }
  window.renderDutyHudSwitch = renderDutyHudSwitch;

  function renderHomeLiveDutyWidget() {
    const container = document.getElementById('home-live-duty-widget');
    if (!container) return;

    const active = getActiveDutyShifts();
    const user = getCurrentUserSafe();

    if (active.length === 0) {
      container.innerHTML = `
        <div class="glass-panel rounded-2xl p-4 sm:p-5 border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div class="flex items-center gap-3.5">
            <div class="w-10 h-10 rounded-xl bg-slate-900 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0">
              <i data-lucide="radio" class="w-5 h-5"></i>
            </div>
            <div>
              <h4 class="font-gobold text-sm sm:text-base text-white tracking-wide">DESPLIEGUE OPERATIVO EN VIVO // LOS SANTOS</h4>
              <p class="font-conthrax text-[11px] text-slate-400">Todos los detectives figuran actualmente en <span class="text-red-400 font-bold">10-10 (Fuera de servicio)</span>.</p>
            </div>
          </div>
          ${user ? `
            <button type="button" onclick="toggleDetectiveDutyStatus()"
              class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-conthrax font-bold text-xs uppercase transition-all flex items-center gap-1.5 shrink-0">
              <span class="w-2 h-2 rounded-full bg-white animate-pulse"></span> Entrar en Servicio (10-8)
            </button>
          ` : `
            <button type="button" onclick="openDiscordAuthModal()"
              class="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 font-conthrax text-xs uppercase transition-all shrink-0">
              Acceso Detectives
            </button>
          `}
        </div>`;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    container.innerHTML = `
      <div class="glass-panel rounded-2xl p-5 border border-emerald-500/40 bg-gradient-to-r from-emerald-950/30 via-slate-900/90 to-slate-900/90 space-y-4">
        <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-emerald-500/20 pb-3">
          <div class="flex items-center gap-2.5">
            <span class="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping"></span>
            <div>
              <h4 class="font-gobold text-base text-white tracking-wide">DETECTIVES EN SERVICIO ACTIVO (${active.length})</h4>
              <p class="font-conthrax text-[10px] text-emerald-300/80 uppercase">Frecuencia Táctica 105.40 MHz // Seguimiento en tiempo real</p>
            </div>
          </div>
          ${user ? `
            <button type="button" onclick="toggleDetectiveDutyStatus()"
              class="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-emerald-500/40 text-emerald-300 font-conthrax text-[11px] font-bold uppercase transition-colors">
              Mi Estado (10-8 / 10-10)
            </button>
          ` : ''}
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          ${active.map(s => `
            <div class="p-3.5 rounded-xl bg-slate-950/90 border border-emerald-500/30 flex items-center justify-between gap-3">
              <div class="flex items-center gap-3 min-w-0">
                <img src="${esc(s.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png')}" alt="Avatar" class="w-10 h-10 rounded-xl object-cover border border-emerald-400/50 shrink-0">
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span class="font-gobold text-sm text-white truncate">${esc(s.agentName)}</span>
                    <span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] font-bold shrink-0">${esc(s.badge || '#DIV')}</span>
                  </div>
                  <p class="font-conthrax text-[10px] text-cyan-300 truncate">${esc(s.sector)}</p>
                  <p class="font-mono text-[10px] text-slate-500 truncate">${esc(s.division || 'División General')}</p>
                </div>
              </div>
              <span data-duty-timer-id="${esc(s.id)}" class="px-2 py-1 rounded bg-emerald-950 border border-emerald-500/40 text-emerald-300 font-mono text-xs font-bold shrink-0">
                ${formatDuration(Date.now() - s.startTime)}
              </span>
            </div>
          `).join('')}
        </div>
      </div>`;
    if (window.lucide) window.lucide.createIcons();
  }
  window.renderHomeLiveDutyWidget = renderHomeLiveDutyWidget;

  window.toggleDetectiveDutyStatus = function () {
    const user = getCurrentUserSafe();
    if (!user) {
      if (typeof openDiscordAuthModal === 'function') openDiscordAuthModal();
      return;
    }
    if (user.status === 'Expulsado' || user.status === 'Suspendido') {
      if (typeof showToast === 'function') showToast('⛔ Tu ficha figura como suspendida o dada de baja. No puedes iniciar servicio.');
      return;
    }

    const active = getActiveDutyShifts().find(s => s.agentId === user.id);
    if (active) {
      const elapsed = Date.now() - active.startTime;
      const minutes = Math.max(1, Math.round(elapsed / 60000));
      const hours   = Math.round((minutes / 60) * 10) / 10;
      const stats   = getAgentTotalHours(user.id);
      const box     = document.getElementById('duty-end-summary-box');
      if (box) {
        box.innerHTML = `
          <div class="flex items-center justify-between border-b border-slate-800 pb-2 mb-3">
            <span class="font-conthrax text-xs text-red-400 font-bold uppercase">Resumen de Guardia // 10-10</span>
            <span class="px-2 py-0.5 rounded bg-red-500/20 text-red-300 font-mono text-[10px]">${esc(active.sector)}</span>
          </div>
          <div class="grid grid-cols-2 gap-3 text-xs font-mono">
            <div><span class="text-slate-500 text-[10px] block">UNIDAD / DIVISIÓN</span><strong class="text-white">${esc(active.division || user.division)}</strong></div>
            <div><span class="text-slate-500 text-[10px] block">INICIO DE TURNO</span><strong class="text-white">${new Date(active.startTime).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</strong></div>
            <div><span class="text-slate-500 text-[10px] block">TIEMPO EN SERVICIO</span><strong class="text-emerald-400 text-sm">${minutes} min (${hours} h)</strong></div>
            <div><span class="text-slate-500 text-[10px] block">ACUMULADO PREVIO</span><strong class="text-amber-300">${stats.hoursDecimal} h</strong></div>
          </div>`;
      }
      const notesEl = document.getElementById('duty-end-notes');
      if (notesEl) notesEl.value = '';
      openModalSafe('modal-duty-end');
    } else {
      const divInput = document.getElementById('duty-start-division');
      if (divInput) divInput.value = user.division || 'División General';
      openModalSafe('modal-duty-start');
    }
  };

  window.submitStartDutyForm = function (e) {
    if (e) e.preventDefault();
    const user = getCurrentUserSafe();
    if (!user) return;

    const sector   = document.getElementById('duty-start-sector')?.value || 'Central Los Santos (Mission Row)';
    const division = document.getElementById('duty-start-division')?.value?.trim() || user.division || 'División General';

    const shifts = getActiveDutyShifts().filter(s => s.agentId !== user.id);
    const newShift = {
      id:        'duty_' + Date.now(),
      agentId:   user.id,
      agentName: user.username,
      badge:     user.badge || '#DIV',
      rankLabel: user.role || 'Detective',
      division,
      sector,
      avatar:    user.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png',
      startTime: Date.now()
    };
    shifts.unshift(newShift);
    saveActiveDutyShifts(shifts);

    closeModalSafe('modal-duty-start');
    if (typeof addAuditLog === 'function') {
      addAuditLog('SERVICIO INICIADO', user.username, user.tag || user.badge, `Inicio 10-8 en ${sector} (${division})`, user.username);
    }
    if (window.DetectiveWebhook) window.DetectiveWebhook.onDutyStart(newShift);
    if (typeof audioEngine !== 'undefined') audioEngine.playKeyClick();
    if (typeof showToast === 'function') showToast(`🟢 En servicio (10-8) en ${sector}.`);

    renderDutyHudSwitch();
    renderHomeLiveDutyWidget();
    renderJefaturaDutyTab();
  };

  function finalizeShiftRecord(agentId, notes, closedByCommander = false) {
    const active = getActiveDutyShifts();
    const idx = active.findIndex(s => s.agentId === agentId);
    if (idx === -1) return null;

    const shift = active[idx];
    const remaining = active.filter((_, i) => i !== idx);
    saveActiveDutyShifts(remaining);

    const endTime = Date.now();
    const durationMs = Math.max(60000, endTime - shift.startTime);
    const durationMinutes = Math.max(1, Math.round(durationMs / 60000));
    const session = {
      id: 'sess_' + endTime,
      agentId: shift.agentId,
      agentName: shift.agentName,
      badge: shift.badge,
      rankLabel: shift.rankLabel,
      division: shift.division,
      sector: shift.sector,
      startTime: shift.startTime,
      endTime,
      durationMinutes,
      durationFormatted: formatDuration(durationMs),
      notes: (notes || '').trim() || (closedByCommander ? 'Cerrado administrativamente por Jefatura' : 'Sin novedades reseñables'),
      closedByCommander
    };

    const sessions = getDutySessions();
    sessions.unshift(session);
    if (sessions.length > 500) sessions.length = 500;
    saveDutySessions(sessions);
    return session;
  }

  window.submitEndDutyForm = function (e) {
    if (e) e.preventDefault();
    const user = getCurrentUserSafe();
    if (!user) return;

    const notes = document.getElementById('duty-end-notes')?.value || '';
    const session = finalizeShiftRecord(user.id, notes, false);

    closeModalSafe('modal-duty-end');
    if (typeof audioEngine !== 'undefined') audioEngine.playKeyClick();
    if (session) {
      if (typeof addAuditLog === 'function') {
        addAuditLog('SERVICIO 10-10', user.username, user.tag || user.badge, `Fin de turno (${session.durationFormatted}, ${session.durationMinutes} min) en ${session.sector}`, user.username);
      }
      if (window.DetectiveWebhook) window.DetectiveWebhook.onDutyEnd(session);
      if (typeof showToast === 'function') showToast(`🔴 10-10 registrado: ${session.durationFormatted} (${session.durationMinutes} min).`);
    }

    renderDutyHudSwitch();
    renderHomeLiveDutyWidget();
    renderJefaturaDutyTab();
  };

  window.forceEndDutyShift = async function (agentId) {
    const canManage = (typeof hasPermission === 'function' && hasPermission('manage_roster')) || (getCurrentUserSafe()?.rankLevel >= 4);
    if (!canManage) return;
    const active = getActiveDutyShifts().find(s => s.agentId === agentId);
    if (!active) return;

    let confirmed = true;
    if (typeof askTacticalConfirm === 'function') {
      confirmed = await askTacticalConfirm({
        title: 'Cerrar Turno de Servicio',
        message: `¿Forzar código 10-10 y contabilizar el turno de ${active.agentName}?`,
        confirmLabel: 'Registrar 10-10'
      });
    }
    if (!confirmed) return;

    const session = finalizeShiftRecord(agentId, 'Turno cerrado por mando de Jefatura', true);
    if (session && typeof addAuditLog === 'function') {
      addAuditLog('SERVICIO 10-10', session.agentName, session.badge, `Turno cerrado por Jefatura (${session.durationMinutes} min)`, getCurrentUserSafe()?.username || 'Jefatura');
    }
    if (session && window.DetectiveWebhook) window.DetectiveWebhook.onDutyEnd(session);
    renderDutyHudSwitch();
    renderHomeLiveDutyWidget();
    renderJefaturaDutyTab();
    if (typeof showToast === 'function') showToast(`🔴 Turno de ${active.agentName} cerrado en 10-10.`);
  };

  function renderJefaturaDutyTab() {
    const container = document.getElementById('jefatura-duty-panel');
    if (!container) return;

    const active   = getActiveDutyShifts();
    const sessions = getDutySessions();
    const roster   = (typeof getJefaturaRoster === 'function') ? getJefaturaRoster() : [];

    // Aggregate hours by agent
    const summaryMap = {};
    roster.forEach(a => {
      summaryMap[a.discordId] = {
        agentId: a.discordId,
        agentName: a.icName,
        badge: a.badge || '#DIV',
        division: a.division || '—',
        sessions: 0,
        minutes: 0
      };
    });
    sessions.forEach(s => {
      if (!summaryMap[s.agentId]) {
        summaryMap[s.agentId] = {
          agentId: s.agentId,
          agentName: s.agentName,
          badge: s.badge || '#DIV',
          division: s.division || '—',
          sessions: 0,
          minutes: 0
        };
      }
      summaryMap[s.agentId].sessions += 1;
      summaryMap[s.agentId].minutes  += (Number(s.durationMinutes) || 0);
    });
    const leaderboard = Object.values(summaryMap)
      .filter(x => x.sessions > 0 || active.some(a => a.agentId === x.agentId))
      .sort((a, b) => b.minutes - a.minutes);

    const totalAllHours = Math.round((sessions.reduce((acc, s) => acc + (Number(s.durationMinutes) || 0), 0) / 60) * 10) / 10;

    container.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono">
        <div class="glass-panel p-4 rounded-xl border border-emerald-500/30">
          <span class="text-[10px] font-conthrax text-slate-400 uppercase block">EN SERVICIO AHORA (10-8)</span>
          <p class="text-2xl font-black text-emerald-400 font-gobold mt-1">${active.length}</p>
        </div>
        <div class="glass-panel p-4 rounded-xl border border-slate-800">
          <span class="text-[10px] font-conthrax text-slate-400 uppercase block">TURNOS REGISTRADOS</span>
          <p class="text-2xl font-black text-white font-gobold mt-1">${sessions.length}</p>
        </div>
        <div class="glass-panel p-4 rounded-xl border border-amber-500/30">
          <span class="text-[10px] font-conthrax text-slate-400 uppercase block">HORAS TOTALES ACUMULADAS</span>
          <p class="text-2xl font-black text-amber-400 font-gobold mt-1">${totalAllHours} h</p>
        </div>
      </div>

      <div class="glass-panel p-5 rounded-2xl border border-slate-800 space-y-3">
        <div class="flex items-center justify-between flex-wrap gap-2 border-b border-slate-800 pb-3">
          <h4 class="font-gobold text-base text-white tracking-wide">Unidades en Servicio Activo (${active.length})</h4>
          <button type="button" onclick="exportDutyReportCSV()"
            class="px-3.5 py-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 font-conthrax text-xs font-bold uppercase transition-colors flex items-center gap-1.5">
            <i data-lucide="download" class="w-3.5 h-3.5"></i> Exportar Horas CSV
          </button>
        </div>
        ${active.length === 0
          ? '<p class="text-xs font-conthrax text-slate-500 py-4 text-center">No hay detectives en servicio activo en este momento.</p>'
          : `<div class="grid grid-cols-1 md:grid-cols-2 gap-3">${active.map(s => `
              <div class="p-3.5 rounded-xl bg-slate-950 border border-emerald-500/30 flex items-center justify-between gap-3">
                <div>
                  <p class="font-gobold text-sm text-white">${esc(s.agentName)} <span class="text-amber-400 font-mono text-xs">${esc(s.badge)}</span></p>
                  <p class="font-conthrax text-[11px] text-cyan-300">${esc(s.sector)}</p>
                  <p class="font-mono text-[10px] text-slate-500">Inicio: ${new Date(s.startTime).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
                <div class="flex items-center gap-2">
                  <span data-duty-timer-id="${esc(s.id)}" class="px-2 py-1 rounded bg-emerald-950 text-emerald-300 font-mono text-xs font-bold">${formatDuration(Date.now() - s.startTime)}</span>
                  <button type="button" onclick="forceEndDutyShift('${esc(s.agentId)}')" title="Forzar 10-10"
                    class="px-2.5 py-1 rounded bg-red-950 hover:bg-red-800 border border-red-500/40 text-red-300 font-conthrax text-[10px] uppercase">10-10</button>
                </div>
              </div>
            `).join('')}</div>`}
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div class="glass-panel p-5 rounded-2xl border border-slate-800 space-y-3">
          <h4 class="font-gobold text-base text-white border-b border-slate-800 pb-2">Cómputo de Horas por Detective</h4>
          ${leaderboard.length === 0
            ? '<p class="text-xs font-conthrax text-slate-500 py-4 text-center">Sin turnos completados todavía.</p>'
            : `<div class="space-y-2 max-h-72 overflow-y-auto custom-scroll pr-1">${leaderboard.map(row => {
                const hrs = Math.round((row.minutes / 60) * 10) / 10;
                return `
                  <div class="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between text-xs font-mono">
                    <div>
                      <span class="text-white font-bold">${esc(row.agentName)}</span>
                      <span class="text-slate-500 ml-1">${esc(row.badge)}</span>
                      <p class="text-[10px] text-slate-500">${esc(row.division)}</p>
                    </div>
                    <div class="text-right">
                      <span class="text-amber-400 font-bold block">${hrs} h (${row.minutes} min)</span>
                      <span class="text-[10px] text-slate-500">${row.sessions} turnos</span>
                    </div>
                  </div>`;
              }).join('')}</div>`}
        </div>

        <div class="glass-panel p-5 rounded-2xl border border-slate-800 space-y-3">
          <h4 class="font-gobold text-base text-white border-b border-slate-800 pb-2">Últimos Turnos Finalizados (10-10)</h4>
          ${sessions.length === 0
            ? '<p class="text-xs font-conthrax text-slate-500 py-4 text-center">No hay historial de turnos 10-10.</p>'
            : `<div class="space-y-2 max-h-72 overflow-y-auto custom-scroll pr-1">${sessions.slice(0, 30).map(s => `
                <div class="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono space-y-1">
                  <div class="flex items-center justify-between">
                    <span class="text-white font-bold">${esc(s.agentName)} <span class="text-slate-400">(${esc(s.badge)})</span></span>
                    <span class="text-emerald-400 font-bold">${esc(s.durationFormatted)}</span>
                  </div>
                  <p class="text-[10px] text-cyan-300">${esc(s.sector)} • ${new Date(s.endTime).toLocaleString('es-ES')}</p>
                  <p class="text-[11px] text-slate-400">${esc(s.notes)}</p>
                </div>
              `).join('')}</div>`}
        </div>
      </div>`;
    if (window.lucide) window.lucide.createIcons();
  }
  window.renderJefaturaDutyTab = renderJefaturaDutyTab;

  window.exportDutyReportCSV = function () {
    const sessions = getDutySessions();
    if (sessions.length === 0) {
      if (typeof showToast === 'function') showToast('ℹ️ No hay turnos 10-10 registrados para exportar.');
      return;
    }
    const headers = ['Agente', 'Placa', 'Rango', 'Division', 'Sector', 'Inicio', 'Fin', 'Duracion', 'Minutos', 'Notas'];
    const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = sessions.map(s => [
      s.agentName,
      s.badge,
      s.rankLabel,
      s.division,
      s.sector,
      new Date(s.startTime).toLocaleString('es-ES'),
      new Date(s.endTime).toLocaleString('es-ES'),
      s.durationFormatted,
      s.durationMinutes,
      s.notes
    ].map(escapeCsv).join(';'));

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `detectives_servicio_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    if (typeof showToast === 'function') showToast('📊 Reporte CSV de horas descargado.');
  };

  // Live 1s timer tick for topbar + active widgets
  setInterval(() => {
    const active = getActiveDutyShifts();
    if (active.length === 0) return;

    const user = getCurrentUserSafe();
    const topTimer = document.getElementById('dd-duty-live-timer');
    if (topTimer && user) {
      const own = active.find(s => s.agentId === user.id);
      if (own) topTimer.textContent = formatDuration(Date.now() - own.startTime);
    }
    document.querySelectorAll('[data-duty-timer-id]').forEach(el => {
      const shiftId = el.getAttribute('data-duty-timer-id');
      const shift = active.find(s => s.id === shiftId);
      if (shift) el.textContent = formatDuration(Date.now() - shift.startTime);
    });
  }, 1000);

  // =========================================================================
  // 2. CENTRO DE NOTIFICACIONES TÁCTICO
  // =========================================================================

  let _notifFilter = 'all';

  function getNotifUserState() {
    const user = getCurrentUserSafe();
    const key = STORAGE.NOTIF_STATE + '_' + (user ? user.id : 'guest');
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || '{}');
      return {
        read: Array.isArray(parsed.read) ? parsed.read : [],
        deleted: Array.isArray(parsed.deleted) ? parsed.deleted : []
      };
    } catch (e) {
      return { read: [], deleted: [] };
    }
  }

  function saveNotifUserState(state) {
    const user = getCurrentUserSafe();
    const key = STORAGE.NOTIF_STATE + '_' + (user ? user.id : 'guest');
    try { localStorage.setItem(key, JSON.stringify(state)); } catch (e) {}
  }

  function buildOperationalNotifications() {
    const user = getCurrentUserSafe();
    const state = getNotifUserState();
    const items = [];

    // Priority 5 Wanted targets (visible to all)
    const wanted = (typeof getActiveWantedList === 'function') ? getActiveWantedList() : [];
    wanted.filter(w => Number(w.level) >= 5 && w.status === 'Buscado').slice(0, 3).forEach(w => {
      items.push({
        id: `wanted_${w.id}`,
        category: 'alerts',
        icon: 'crosshair',
        colorClass: 'text-red-400',
        title: `Prioridad Máxima: ${w.name}`,
        message: `Recompensa ${w.bounty || '$—'} • Última zona: ${w.lastSeen || 'Desconocida'}`,
        targetHref: '#buscados'
      });
    });

    if (user) {
      // Unread messages from Jefatura
      if (typeof dbGetMessages === 'function') {
        const jefMsgs = dbGetMessages('jefatura', user.id).filter(m => m.to_id === user.id && !m.read);
        if (jefMsgs.length > 0) {
          const latest = jefMsgs[jefMsgs.length - 1];
          items.push({
            id: `msg_jef_${latest.id}`,
            category: 'messages',
            icon: 'message-square',
            colorClass: 'text-emerald-400',
            title: `Mensaje de Jefatura (${jefMsgs.length} sin leer)`,
            message: String(latest.content || '').slice(0, 90),
            targetHref: '#mi-perfil'
          });
        }
      }

      // Personal faltas alert
      if (typeof dbGetFaltas === 'function') {
        const faltas = dbGetFaltas(user.id);
        if (faltas.length > 0) {
          items.push({
            id: `falta_${faltas[0].id}`,
            category: 'alerts',
            icon: 'alert-octagon',
            colorClass: 'text-amber-400',
            title: `Anotación Disciplinaria (${String(faltas[0].level || 'leve').toUpperCase()})`,
            message: `${faltas[0].type || 'Falta'} — ${String(faltas[0].description || '').slice(0, 70)}`,
            targetHref: '#mi-perfil'
          });
        }
      }

      // High-command alerts
      const isCmd = user.isHighCommand || (typeof hasPermission === 'function' && hasPermission('manage_roster'));
      if (isCmd && typeof dbGetSolicitudes === 'function') {
        const pendingSols = dbGetSolicitudes().filter(s => s.status === 'pendiente');
        if (pendingSols.length > 0) {
          items.push({
            id: `sol_pending_${pendingSols.length}_${pendingSols[0].id}`,
            category: 'alerts',
            icon: 'inbox',
            colorClass: 'text-amber-400',
            title: `${pendingSols.length} Solicitud(es) de Subdivisión`,
            message: `Última: ${pendingSols[0].subdivision} por ${pendingSols[0].chiefName}`,
            targetHref: '#jefatura',
            jefaturaTab: 'solicitudes'
          });
        }
      }

      // High-priority tips for authorized investigators
      if (typeof hasPermission === 'function' && hasPermission('view_tips') && typeof getCachedTips === 'function') {
        const highTips = getCachedTips().filter(t => String(t.priority || '').toLowerCase() === 'alta').slice(0, 2);
        highTips.forEach(t => {
          items.push({
            id: `tip_${t.code}`,
            category: 'alerts',
            icon: 'shield-alert',
            colorClass: 'text-red-400',
            title: `Pista Prioritaria ${t.code}`,
            message: `${t.location || 'Los Santos'} — ${String(t.description || '').slice(0, 65)}`,
            targetHref: '#denuncias'
          });
        });
      }
    }

    return items
      .filter(it => !state.deleted.includes(it.id))
      .map(it => ({ ...it, isRead: state.read.includes(it.id) }));
  }

  function renderNotificationsUI() {
    const all = buildOperationalNotifications();
    const unreadCount = all.filter(n => !n.isRead).length;

    const badge = document.getElementById('dd-notif-badge');
    if (badge) {
      badge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
      badge.classList.toggle('hidden', unreadCount === 0);
    }

    const listEl = document.getElementById('dd-notif-list');
    if (!listEl) return;

    const filtered = all.filter(n => {
      if (_notifFilter === 'unread') return !n.isRead;
      if (_notifFilter === 'messages') return n.category === 'messages';
      if (_notifFilter === 'alerts') return n.category === 'alerts';
      return true;
    });

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="py-8 text-center text-xs font-conthrax text-slate-500">Sin notificaciones en esta categoría.</div>`;
      return;
    }

    listEl.innerHTML = filtered.map(n => `
      <div onclick="handleDdNotificationClick('${esc(n.id)}', '${esc(n.targetHref)}', '${esc(n.jefaturaTab || '')}')"
        class="p-3 rounded-xl border ${n.isRead ? 'bg-slate-950/60 border-slate-800/70 opacity-75' : 'bg-slate-900 border-amber-500/40'} hover:border-amber-400 cursor-pointer transition-all flex items-start justify-between gap-2.5">
        <div class="flex items-start gap-2.5 min-w-0">
          <div class="w-7 h-7 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center ${n.colorClass} shrink-0 mt-0.5">
            <i data-lucide="${esc(n.icon)}" class="w-3.5 h-3.5"></i>
          </div>
          <div class="min-w-0">
            <p class="font-conthrax text-[11px] text-white font-bold truncate">${esc(n.title)}</p>
            <p class="font-mono text-[11px] text-slate-400 line-clamp-2 mt-0.5">${esc(n.message)}</p>
          </div>
        </div>
        <button type="button" onclick="event.stopPropagation(); dismissDdNotification('${esc(n.id)}')" title="Descartar"
          class="text-slate-500 hover:text-red-400 p-1 shrink-0">
          <i data-lucide="x" class="w-3.5 h-3.5"></i>
        </button>
      </div>
    `).join('');
    if (window.lucide) window.lucide.createIcons();
  }
  window.renderNotificationsUI = renderNotificationsUI;

  window.toggleDdNotificationsPanel = function () {
    const panel = document.getElementById('dd-notif-dropdown');
    if (!panel) return;
    panel.classList.toggle('hidden');
    if (!panel.classList.contains('hidden')) renderNotificationsUI();
  };

  window.setDdNotificationFilter = function (filter) {
    _notifFilter = filter || 'all';
    document.querySelectorAll('.dd-notif-filter-btn').forEach(btn => {
      const active = btn.getAttribute('data-filter') === _notifFilter;
      btn.classList.toggle('bg-amber-500', active);
      btn.classList.toggle('text-black', active);
      btn.classList.toggle('bg-slate-800', !active);
      btn.classList.toggle('text-slate-300', !active);
    });
    renderNotificationsUI();
  };

  window.handleDdNotificationClick = function (id, targetHref, jefTab) {
    const state = getNotifUserState();
    if (!state.read.includes(id)) {
      state.read.push(id);
      saveNotifUserState(state);
    }
    const panel = document.getElementById('dd-notif-dropdown');
    if (panel) panel.classList.add('hidden');
    renderNotificationsUI();
    if (jefTab && typeof window.switchJefaturaTab === 'function') {
      window.switchJefaturaTab(jefTab);
    }
    if (targetHref) {
      const target = document.querySelector(targetHref);
      if (target) target.scrollIntoView({ behavior: 'smooth' });
    }
  };

  window.dismissDdNotification = function (id) {
    const state = getNotifUserState();
    if (!state.deleted.includes(id)) state.deleted.push(id);
    saveNotifUserState(state);
    renderNotificationsUI();
  };

  window.markAllDdNotificationsRead = function () {
    const all = buildOperationalNotifications();
    const state = getNotifUserState();
    all.forEach(n => { if (!state.read.includes(n.id)) state.read.push(n.id); });
    saveNotifUserState(state);
    renderNotificationsUI();
  };

  document.addEventListener('click', (e) => {
    const wrap = document.getElementById('dd-notif-wrapper');
    const panel = document.getElementById('dd-notif-dropdown');
    if (wrap && panel && !panel.classList.contains('hidden') && !wrap.contains(e.target)) {
      panel.classList.add('hidden');
    }
  });

  // =========================================================================
  // 3. CONFIGURACIÓN WEBHOOK DISCORD & RESPALDO JSON EN JEFATURA
  // =========================================================================

  function renderJefaturaConfigTab() {
    const input = document.getElementById('jef-webhook-url-input');
    const badge = document.getElementById('jef-webhook-status-badge');
    if (input && window.DetectiveWebhook) {
      input.value = window.DetectiveWebhook.getWebhookUrl();
    }
    if (badge && window.DetectiveWebhook) {
      const configured = window.DetectiveWebhook.isConfigured();
      badge.textContent = configured ? 'ACTIVO // CONECTADO' : 'NO CONFIGURADO';
      badge.className = configured
        ? 'px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-conthrax text-[10px] font-bold'
        : 'px-2.5 py-1 rounded bg-slate-800 text-slate-400 border border-slate-700 font-conthrax text-[10px] font-bold';
    }
  }
  window.renderJefaturaConfigTab = renderJefaturaConfigTab;

  window.saveDiscordWebhookConfig = function () {
    const input = document.getElementById('jef-webhook-url-input');
    if (!input || !window.DetectiveWebhook) return;
    const ok = window.DetectiveWebhook.setWebhookUrl(input.value);
    if (!ok) {
      if (typeof showToast === 'function') showToast('⚠️ URL inválida. Debe iniciar por https://discord.com/api/webhooks/');
      return;
    }
    renderJefaturaConfigTab();
    if (typeof showToast === 'function') showToast('✅ Webhook de Discord guardado y activado.');
  };

  window.testDiscordWebhookConfig = async function () {
    if (!window.DetectiveWebhook) return;
    const res = await window.DetectiveWebhook.testWebhook();
    if (res.ok) {
      if (typeof showToast === 'function') showToast('✅ Embed de prueba enviado correctamente a Discord.');
    } else {
      if (typeof showToast === 'function') showToast(`❌ Fallo al probar Webhook: ${res.error}`);
    }
  };

  window.clearDiscordWebhookConfig = function () {
    if (!window.DetectiveWebhook) return;
    window.DetectiveWebhook.clearWebhookUrl();
    renderJefaturaConfigTab();
    if (typeof showToast === 'function') showToast('🗑️ Webhook de Discord desconectado.');
  };

  window.exportFullPortalDossier = function () {
    const dump = {
      exportedAt: new Date().toISOString(),
      portal: 'LSPD Detective Division',
      ranks: typeof getRankList === 'function' ? getRankList() : [],
      roster: typeof getJefaturaRoster === 'function' ? getJefaturaRoster() : [],
      cases: typeof getActiveCasesList === 'function' ? getActiveCasesList() : [],
      reports: typeof getActiveConfidentialReports === 'function' ? getActiveConfidentialReports() : [],
      wanted: typeof getActiveWantedList === 'function' ? getActiveWantedList() : [],
      tips: typeof getCachedTips === 'function' ? getCachedTips() : [],
      auditLogs: typeof getAuditLogs === 'function' ? getAuditLogs() : [],
      dutyActive: getActiveDutyShifts(),
      dutySessions: getDutySessions()
    };
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `detective_division_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    if (typeof showToast === 'function') showToast('💾 Respaldo completo JSON descargado.');
  };

  window.exportAuditLogsJSON = function () {
    const logs = typeof getAuditLogs === 'function' ? getAuditLogs() : [];
    const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `detective_audit_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    if (typeof showToast === 'function') showToast('💾 Historial de auditoría exportado en JSON.');
  };

  // =========================================================================
  // 4. SUBIDA LOCAL DE IMÁGENES (FileReader + Redimensión Canvas)
  // =========================================================================

  window.handleLocalImageFileSelect = function (fileInput, targetInputId, previewImgId = '', maxWidth = 800, persistToProfile = false) {
    const file = fileInput && fileInput.files && fileInput.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      if (typeof showToast === 'function') showToast('⚠️ Selecciona un archivo de imagen válido.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const rawDataUrl = ev.target.result;
      const img = new Image();
      img.onload = async () => {
        let finalUrl = rawDataUrl;
        try {
          if (img.width > maxWidth || file.size > 220000) {
            const scale = Math.min(1, maxWidth / img.width);
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            finalUrl = canvas.toDataURL('image/jpeg', 0.82);
          }
        } catch (err) {}

        const targetEl = targetInputId ? document.getElementById(targetInputId) : null;
        if (targetEl) targetEl.value = finalUrl;
        const prevEl = previewImgId ? document.getElementById(previewImgId) : null;
        if (prevEl) prevEl.src = finalUrl;

        if (persistToProfile) {
          const user = getCurrentUserSafe();
          if (user) {
            user.avatar = finalUrl;
            try { localStorage.setItem('dd_discord_user', JSON.stringify(user)); } catch (e) {}
            const topbarAv = document.getElementById('topbar-discord-avatar');
            if (topbarAv) topbarAv.src = finalUrl;
            if (typeof getJefaturaRoster === 'function' && typeof dbUpsertAgent === 'function') {
              const roster = getJefaturaRoster();
              const agent = roster.find(a => a.discordId === user.id);
              if (agent) {
                agent.avatar = finalUrl;
                await dbUpsertAgent(agent);
              }
            }
          }
        }
        if (typeof showToast === 'function') showToast('🖼️ Imagen cargada y optimizada.');
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  // =========================================================================
  // 5. NORMATIVA EXPANDIR / COLAPSAR CAPÍTULOS
  // =========================================================================

  let _normativaCollapsed = false;
  window.toggleAllNormativaCards = function () {
    _normativaCollapsed = !_normativaCollapsed;
    document.querySelectorAll('.normativa-card ul').forEach(ul => {
      ul.classList.toggle('hidden', _normativaCollapsed);
    });
    const label = document.getElementById('normativa-toggle-label');
    if (label) label.textContent = _normativaCollapsed ? 'Expandir Todo' : 'Contraer Todo';
  };

  // Hook into DOMContentLoaded after app.js initializes state
  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
      renderDutyHudSwitch();
      renderHomeLiveDutyWidget();
      renderNotificationsUI();
      renderJefaturaDutyTab();
      renderJefaturaConfigTab();
    }, 350);
  });
})();
