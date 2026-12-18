(() => {
  const csrfToken =
    document.querySelector('meta[name="csrf-token"]')?.content ?? "";
  const ROW_FADE_MS = 200;

  const CANCEL_CLASSES =
    "font-medium rounded-lg text-surface-500 hover:text-surface-700 hover:bg-surface-100 transition cursor-pointer";

  const enterConfirm = (btn) => {
    btn.dataset.confirming = "1";
    btn.textContent = "Confirm?";
    btn.classList.replace("text-red-500", "text-red-700");
    btn.classList.replace("hover:bg-red-50", "bg-red-50");

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    cancel.className = `cancel-btn px-3 py-1.5 text-xs ${CANCEL_CLASSES}`;
    cancel.addEventListener("click", () => resetConfirm(btn));
    btn.closest("td").querySelector("div").appendChild(cancel);
  };

  const resetConfirm = (btn) => {
    btn.dataset.confirming = "";
    btn.textContent = "Delete";
    btn.classList.replace("text-red-700", "text-red-500");
    btn.classList.replace("bg-red-50", "hover:bg-red-50");
    removeCancel(btn);
  };

  const removeCancel = (btn) => {
    const cancel = btn.closest("td").querySelector(".cancel-btn");
    if (cancel) cancel.remove();
  };

  const FAILURE_LABELS = { 401: "Logged out", 403: "Reload page" };

  const showFailure = (btn, status) => {
    btn.dataset.confirming = "";
    btn.textContent = FAILURE_LABELS[status] ?? "Error";
    btn.classList.replace("text-red-500", "text-red-700");
    btn.classList.replace("bg-red-50", "hover:bg-red-50");
    btn.disabled = false;
  };

  const readCount = () => {
    const countEl = document.getElementById("paste-count");
    return countEl ? parseInt(countEl.textContent, 10) : NaN;
  };

  const setCount = (count) => {
    document.getElementById("paste-count").textContent = `${count} total`;
    if (count === 0) document.getElementById("trashAllBtn")?.remove();
  };

  const decrementCount = () => {
    const count = readCount();
    if (!isNaN(count)) setCount(count - 1);
  };

  const showEmptyState = () => {
    const table = document.querySelector("[data-paste-table]");
    const template = document.getElementById("empty-state-tpl");
    table.replaceWith(template.content.cloneNode(true));
  };

  const goToPreviousPage = () => {
    const page =
      parseInt(new URLSearchParams(location.search).get("page"), 10) || 1;
    location.assign(`/admin?page=${Math.max(1, page - 1)}`);
  };

  const removeRow = (row) => {
    row.style.transition = `opacity ${ROW_FADE_MS}ms`;
    row.style.opacity = "0";
    setTimeout(() => {
      const tbody = row.closest("tbody");
      row.remove();
      if (tbody.querySelectorAll("tr").length > 0) return;
      if (readCount() > 0) goToPreviousPage();
      else showEmptyState();
    }, ROW_FADE_MS);
  };

  const deletePaste = async (btn) => {
    btn.disabled = true;
    btn.textContent = "...";
    removeCancel(btn);

    try {
      const res = await fetch(`/admin/pastes/${btn.dataset.id}`, {
        method: "DELETE",
        headers: { "x-csrf-token": csrfToken, Accept: "application/json" },
      });
      if (!res.ok && res.status !== 404) return showFailure(btn, res.status);
      decrementCount();
      const row = document.querySelector(`tr[data-row-id="${btn.dataset.id}"]`);
      if (row) removeRow(row);
    } catch {
      showFailure(btn);
    }
  };

  const trashBtn = document.getElementById("trashAllBtn");

  const enterTrashConfirm = () => {
    trashBtn.dataset.confirming = "1";
    trashBtn.textContent = `Delete all ${readCount()}?`;
    trashBtn.classList.replace("text-red-500", "text-red-700");
    trashBtn.classList.replace("hover:bg-red-50", "bg-red-50");

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.id = "trashAllCancel";
    cancel.textContent = "Cancel";
    cancel.className = `px-3 py-1.5 text-sm ${CANCEL_CLASSES}`;
    cancel.addEventListener("click", resetTrashConfirm);
    trashBtn.after(cancel);
  };

  const resetTrashConfirm = () => {
    trashBtn.dataset.confirming = "";
    trashBtn.textContent = "Trash all";
    trashBtn.classList.replace("text-red-700", "text-red-500");
    trashBtn.classList.replace("bg-red-50", "hover:bg-red-50");
    document.getElementById("trashAllCancel")?.remove();
  };

  const showAllTrashed = () => {
    document.querySelector("[data-pagination]")?.remove();
    if (document.querySelector("[data-paste-table]")) showEmptyState();
    setCount(0);
    history.replaceState(null, "", "/admin");
  };

  const trashAll = async () => {
    trashBtn.disabled = true;
    trashBtn.textContent = "...";
    document.getElementById("trashAllCancel")?.remove();

    try {
      const res = await fetch("/admin/pastes", {
        method: "DELETE",
        headers: { "x-csrf-token": csrfToken, Accept: "application/json" },
      });
      if (!res.ok) return showFailure(trashBtn, res.status);
      showAllTrashed();
    } catch {
      showFailure(trashBtn);
    }
  };

  trashBtn?.addEventListener("click", () => {
    if (trashBtn.dataset.confirming) trashAll();
    else enterTrashConfirm();
  });

  document.querySelectorAll(".delete-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.confirming) deletePaste(btn);
      else enterConfirm(btn);
    });
  });
})();
