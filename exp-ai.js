(() => {
  "use strict";
  const supabase = window.NAGA_SUPABASE;
  const $ = (id) => document.getElementById(id);
  const panel = $("expAiPanel");
  const toggle = $("expAiToggle");
  const close = $("expAiClose");
  const form = $("expAiForm");
  const input = $("expAiInput");
  const messages = $("expAiMessages");
  const send = $("expAiSend");
  if (!panel || !toggle || !form) return;

  let history = [];
  let busy = false;

  function appendMessage(role, text) {
    const item = document.createElement("div");
    item.className = "exp-ai-message " + (role === "user" ? "user" : "assistant");
    const label = document.createElement("span");
    label.className = "exp-ai-label";
    label.textContent = role === "user" ? "Kamu" : "EXP AI";
    const content = document.createElement("p");
    content.textContent = text;
    item.append(label, content);
    messages.appendChild(item);
    messages.scrollTop = messages.scrollHeight;
  }

  function showPanel(show) {
    panel.hidden = !show;
    toggle.setAttribute("aria-expanded", String(show));
    if (show) input.focus();
  }
  toggle.addEventListener("click", () => {
    const guidePanel = $("nagaAssistantPanel");
    const guideButton = $("nagaAssistantButton");
    if (panel.hidden && guidePanel) {
      guidePanel.hidden = true;
      guideButton?.setAttribute("aria-expanded", "false");
    }
    showPanel(panel.hidden);
  });
  close.addEventListener("click", () => showPanel(false));

  document.querySelectorAll("[data-exp-ai-prompt]").forEach((button) => {
    button.addEventListener("click", () => {
      input.value = button.getAttribute("data-exp-ai-prompt") || "";
      form.requestSubmit();
    });
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message || busy) return;
    if (!supabase?.functions) {
      appendMessage("assistant", "Sesi aplikasi belum siap. Muat ulang aplikasi lalu coba lagi.");
      return;
    }

    busy = true;
    send.disabled = true;
    input.disabled = true;
    appendMessage("user", message);
    input.value = "";
    const loading = document.createElement("div");
    loading.className = "exp-ai-message assistant";
    loading.textContent = "EXP AI sedang menganalisis…";
    messages.appendChild(loading);
    messages.scrollTop = messages.scrollHeight;

    try {
      const context = typeof window.NAGA_AI_GET_CONTEXT === "function"
        ? window.NAGA_AI_GET_CONTEXT()
        : [];
      const { data, error } = await supabase.functions.invoke("exp-ai", {
        body: { message, history, context }
      });
      loading.remove();
      if (error) {
        let detail = error.message || "Permintaan AI gagal.";
        if (error.context?.clone) {
          try {
            const body = await error.context.clone().json();
            detail = body.error || detail;
          } catch {}
        }
        throw new Error(detail);
      }
      if (!data?.answer) throw new Error(data?.error || "AI tidak mengirim jawaban.");
      appendMessage("assistant", data.answer);
      history.push({ role: "user", content: message }, { role: "assistant", content: data.answer });
      history = history.slice(-8);
    } catch (error) {
      loading.remove();
      appendMessage("assistant", error.message || "Terjadi gangguan. Silakan coba lagi.");
    } finally {
      busy = false;
      send.disabled = false;
      input.disabled = false;
      input.focus();
    }
  });
})();
