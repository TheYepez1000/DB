/**
 * DETECTIVE DIVISION // DISCORD WEBHOOK AUDIT LOGGER
 * Cola asíncrona con throttle (700 ms) para registrar eventos clave
 * del portal (accesos, expedientes, informes, servicio, faltas y rangos)
 * en un canal privado de Discord mediante Webhook.
 */
(function () {
  'use strict';

  const WEBHOOK_STORAGE_KEY = 'dd_webhook_url';

  const WEBHOOK_COLORS = {
    login:        0x5865F2,
    logout:       0x64748B,
    duty_on:      0x10B981,
    duty_off:     0xEF4444,
    case:         0xF59E0B,
    report:       0x3B82F6,
    wanted:       0xDC2626,
    tip:          0xEAB308,
    disciplinary: 0xEF4444,
    rank:         0xD4AF37,
    roster:       0x06B6D4,
    subdivision:  0x6366F1,
    config:       0x38BDF8,
    info:         0x475569
  };

  const WEBHOOK_EMOJIS = {
    login:        '🟢',
    logout:       '🔴',
    duty_on:      '🚓',
    duty_off:     '🏁',
    case:         '📁',
    report:       '📄',
    wanted:       '🎯',
    tip:          '📩',
    disciplinary: '⚠️',
    rank:         '🎖️',
    roster:       '🪪',
    subdivision:  '🛡️',
    config:       '⚙️',
    info:         'ℹ️'
  };

  function isValidDiscordWebhook(url) {
    if (!url || typeof url !== 'string') return false;
    const trimmed = url.trim();
    return (
      trimmed.startsWith('https://discord.com/api/webhooks/') ||
      trimmed.startsWith('https://discordapp.com/api/webhooks/')
    );
  }

  class DetectiveWebhookLogger {
    constructor() {
      this._queue = [];
      this._sending = false;
    }

    getWebhookUrl() {
      try {
        return (localStorage.getItem(WEBHOOK_STORAGE_KEY) || '').trim();
      } catch (e) {
        return '';
      }
    }

    isConfigured() {
      return isValidDiscordWebhook(this.getWebhookUrl());
    }

    setWebhookUrl(url) {
      const clean = (url || '').trim();
      if (!isValidDiscordWebhook(clean)) {
        return false;
      }
      localStorage.setItem(WEBHOOK_STORAGE_KEY, clean);
      this.log(
        'config',
        'Webhook de Auditoría Configurado',
        'El enlace de registros hacia Discord ha sido guardado desde Jefatura.',
        [{ name: 'Estado', value: 'Activo // Cifrado TLS', inline: true }]
      );
      return true;
    }

    clearWebhookUrl() {
      localStorage.removeItem(WEBHOOK_STORAGE_KEY);
    }

    log(type, title, description, fields = [], footer = '') {
      const webhookUrl = this.getWebhookUrl();
      if (!isValidDiscordWebhook(webhookUrl)) return;

      const color = WEBHOOK_COLORS[type] || WEBHOOK_COLORS.info;
      const emoji = WEBHOOK_EMOJIS[type] || 'ℹ️';
      const safeFields = (Array.isArray(fields) ? fields : []).slice(0, 12).map(f => ({
        name: String(f.name || 'Campo').slice(0, 256),
        value: String(f.value || '—').slice(0, 1024),
        inline: Boolean(f.inline)
      }));

      const payload = {
        username: 'MDC Detective Division // Logger',
        embeds: [
          {
            title: `${emoji} ${String(title || 'Evento').slice(0, 240)}`,
            description: description ? String(description).slice(0, 3500) : undefined,
            color,
            fields: safeFields,
            footer: {
              text: footer || 'LSPD Detective Division // Sistema Central de Auditoría'
            },
            timestamp: new Date().toISOString()
          }
        ]
      };

      this._queue.push({ webhookUrl, payload });
      if (!this._sending) this._processQueue();
    }

    async _processQueue() {
      if (this._sending || this._queue.length === 0) return;
      this._sending = true;
      while (this._queue.length > 0) {
        const item = this._queue.shift();
        try {
          await fetch(item.webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(item.payload)
          });
        } catch (err) {
          console.warn('[Webhook] Error al enviar embed a Discord:', err);
        }
        await new Promise(resolve => setTimeout(resolve, 700));
      }
      this._sending = false;
    }

    async testWebhook() {
      const url = this.getWebhookUrl();
      if (!isValidDiscordWebhook(url)) {
        return { ok: false, error: 'URL inválida o no configurada.' };
      }
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: 'MDC Detective Division // Logger',
            embeds: [
              {
                title: '✅ Prueba de Enlace Discord Completada',
                description: 'El canal de registros de la **Detective Division** está vinculado correctamente al portal web.',
                color: WEBHOOK_COLORS.duty_on,
                fields: [
                  { name: 'Fecha', value: new Date().toLocaleString('es-ES'), inline: true },
                  { name: 'Protocolo', value: 'HTTPS // JSON Embed', inline: true }
                ],
                footer: { text: 'LSPD Detective Division // Diagnóstico de Jefatura' },
                timestamp: new Date().toISOString()
              }
            ]
          })
        });
        if (!res.ok) {
          return { ok: false, error: `Discord respondió HTTP ${res.status}` };
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : 'Error de red' };
      }
    }

    fromAuditLog(action, agentName, discordTag, detail, commander) {
      if (!this.isConfigured()) return;
      const act = String(action || '').toUpperCase();
      if (act === 'CHAT_MENSAJE') return;

      let type = 'info';
      if (act.includes('RANGO') || act.includes('MANDO') || act.includes('PERMISOS')) type = 'rank';
      else if (act.includes('EXPULSIÓN') || act.includes('FALTA')) type = 'disciplinary';
      else if (act.includes('EXPEDIENTE')) type = 'case';
      else if (act.includes('INFORME')) type = 'report';
      else if (act.includes('BUSCADO') || act.includes('CAPTURA') || act.includes('FUGITIVO')) type = 'wanted';
      else if (act.includes('SUBDIVISIÓN') || act.includes('ALTA') || act.includes('BAJA')) type = 'subdivision';
      else if (act.includes('SERVICIO INICIADO')) type = 'duty_on';
      else if (act.includes('SERVICIO 10-10')) type = 'duty_off';
      else if (act.includes('INCORPORACIÓN') || act.includes('REGISTRO') || act.includes('CENSO')) type = 'roster';

      this.log(
        type,
        action,
        detail || 'Acción registrada en auditoría del departamento.',
        [
          { name: 'Objetivo / Referencia', value: agentName || '—', inline: true },
          { name: 'Identificador', value: discordTag || '—', inline: true },
          { name: 'Ejecutado por', value: commander || 'Sistema', inline: true }
        ]
      );
    }

    onLogin(user) {
      if (!user || !this.isConfigured()) return;
      this.log(
        'login',
        'Inicio de Sesión en Portal MDC',
        `El oficial **${user.username}** ha iniciado sesión con Discord OAuth2.`,
        [
          { name: 'Placa', value: user.badge || '—', inline: true },
          { name: 'Rango', value: user.role || '—', inline: true },
          { name: 'Subdivisión', value: user.division || '—', inline: true }
        ]
      );
    }

    onLogout(user) {
      if (!user || !this.isConfigured()) return;
      this.log(
        'logout',
        'Cierre de Sesión en Portal',
        `El oficial **${user.username}** cerró su sesión activa.`,
        [{ name: 'Placa', value: user.badge || '—', inline: true }]
      );
    }

    onTipSubmit(tip) {
      if (!tip || !this.isConfigured()) return;
      this.log(
        'tip',
        `Nueva Pista Anónima [${tip.code}]`,
        String(tip.desc || '').slice(0, 450),
        [
          { name: 'Categoría', value: tip.category || '—', inline: true },
          { name: 'Prioridad', value: String(tip.priority || 'media').toUpperCase(), inline: true },
          { name: 'Ubicación', value: tip.location || '—', inline: false }
        ]
      );
    }

    onDutyStart(shift) {
      if (!shift || !this.isConfigured()) return;
      this.log(
        'duty_on',
        'Inicio de Servicio Operativo (10-8)',
        `El detective **${shift.agentName}** ha entrado en servicio activo.`,
        [
          { name: 'Placa / Rango', value: `${shift.badge || '—'} · ${shift.rankLabel || '—'}`, inline: true },
          { name: 'Sector', value: shift.sector || 'Los Santos', inline: true },
          { name: 'Subdivisión', value: shift.division || 'General', inline: true }
        ]
      );
    }

    onDutyEnd(session) {
      if (!session || !this.isConfigured()) return;
      this.log(
        'duty_off',
        'Fin de Servicio Registrado (10-10)',
        `El detective **${session.agentName}** ha cerrado su turno tras **${session.durationFormatted}**.`,
        [
          { name: 'Sector', value: session.sector || 'Los Santos', inline: true },
          { name: 'Duración', value: `${session.durationMinutes} min (${session.durationFormatted})`, inline: true },
          { name: 'Novedades', value: session.notes || 'Sin novedades reseñables', inline: false }
        ]
      );
    }
  }

  window.DetectiveWebhook = new DetectiveWebhookLogger();
})();
