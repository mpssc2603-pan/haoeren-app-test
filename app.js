const STORAGE_KEY = "haoeren_mvp_v0_4";
const LEGACY_KEYS = ["haoeren_mvp_v0_3", "haoeren_mvp_v0_2", "haoeren_mvp_v0_1"];

const categories = {
  income: ["薪資","獎金","副業","投資領回","中獎","變賣","退款","贈與"],
  expense: ["餐飲費","交通費","生活開銷","手機費","房租/房貸","水電瓦斯","保險","醫療保健","娛樂休閒","家庭支出","工作支出","其他支出"],
  saving: ["緊急預備金","100萬目標","旅遊基金","買車基金","買房基金","投資準備金","家庭基金","其他目標"],
  repay: ["信用卡","信貸","車貸","房貸","親友借款","公司借款","分期付款","其他負債"]
};

const defaults = {
  settings: {
    theme: "light",
    cardOrder: "debt-first",
    baseSavings: 0,
    savingTarget: 0,
    debtOriginal: 0,
    debtRemainingBase: 0,
    monthlyBudget: 0,
    monthlyRepayPlan: 0
  },
  records: []
};

let state = loadState();
let currentDetailMode = "summary";
let returnToDetailAfterEdit = null;

const $ = (id) => document.getElementById(id);
const todayISO = () => new Date().toISOString().slice(0,10);
const nowISO = () => new Date().toISOString();

function loadState(){
  const keys = [STORAGE_KEY, ...LEGACY_KEYS];
  for(const key of keys){
    try{
      const raw = localStorage.getItem(key);
      if(!raw) continue;
      const parsed = JSON.parse(raw);
      const migrated = normalizeState(parsed);
      if(key !== STORAGE_KEY){
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      }
      return migrated;
    }catch(e){}
  }
  return structuredClone(defaults);
}

function normalizeState(input){
  return {
    settings: {...defaults.settings, ...(input?.settings || {})},
    records: Array.isArray(input?.records) ? input.records.map(r => ({
      id: r.id || String(Date.now() + Math.random()),
      type: r.type || "expense",
      date: r.date || todayISO(),
      amount: Number(r.amount || 0),
      category: r.category || "未分類",
      note: r.note || "",
      createdAt: r.createdAt || nowISO(),
      updatedAt: r.updatedAt || r.createdAt || nowISO()
    })).filter(r => r.amount > 0) : []
  };
}

function saveState(){
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function money(n){
  const val = Math.round(Number(n || 0));
  const abs = Math.abs(val).toLocaleString("zh-TW");
  return val < 0 ? `-NT$ ${abs}` : `NT$ ${abs}`;
}
function plainMoney(n){
  const val = Math.round(Number(n || 0));
  return `${val.toLocaleString("zh-TW")} 元`;
}
function pct(n){
  return `${Math.max(0, Math.min(100, Number(n || 0))).toFixed(0)}%`;
}
function sumRecords(type, filterFn = () => true){
  return state.records.filter(r => r.type === type && filterFn(r)).reduce((acc, r) => acc + Number(r.amount || 0), 0);
}
function isThisMonth(record){
  const d = new Date(record.date + "T00:00:00");
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}

function calc(){
  const s = state.settings;
  const allSaved = sumRecords("saving");
  const allRepaid = sumRecords("repay");
  const savingsTotal = Number(s.baseSavings || 0) + allSaved;

  const savingTarget = Math.max(0, Number(s.savingTarget || 0));
  const savingGap = savingTarget > 0 ? Math.max(0, savingTarget - savingsTotal) : 0;
  const savingProgress = savingTarget > 0 ? clamp((savingsTotal / savingTarget) * 100, 0, 100) : 0;

  const debtRemaining = Math.max(0, Number(s.debtRemainingBase || 0) - allRepaid);
  const debtOriginal = Math.max(0, Number(s.debtOriginal || 0));
  const debtCleared = debtOriginal > 0 ? clamp(((debtOriginal - debtRemaining) / debtOriginal) * 100, 0, 100) : 0;

  const monthlyRepayPlan = Math.max(0, Number(s.monthlyRepayPlan || 0));
  const debtDays = debtRemaining <= 0 ? 0 : monthlyRepayPlan > 0 ? Math.ceil((debtRemaining / monthlyRepayPlan) * 30) : 0;

  const monthIncome = sumRecords("income", isThisMonth);
  const monthExpense = sumRecords("expense", isThisMonth);
  const monthSpent = monthExpense;
  const monthSaved = sumRecords("saving", isThisMonth);
  const monthRepaid = sumRecords("repay", isThisMonth);
  const monthRemaining = Number(s.monthlyBudget || 0) + monthIncome - monthExpense - monthSaved - monthRepaid;

  const now = new Date();
  const lastDay = new Date(now.getFullYear(), now.getMonth()+1, 0).getDate();
  const daysLeft = Math.max(1, lastDay - now.getDate() + 1);
  const todaySuggestedLimit = monthRemaining > 0 ? monthRemaining / daysLeft : 0;
  const monthOverspent = monthRemaining < 0 ? Math.abs(monthRemaining) : 0;
  const hasMonthlyRecords = state.records.some(isThisMonth);

  return {
    savingsTotal, savingTarget, savingGap, savingProgress,
    debtRemaining, debtCleared, debtDays,
    monthIncome, monthExpense, monthSpent, monthSaved, monthRepaid,
    monthRemaining, todaySuggestedLimit, monthOverspent, hasMonthlyRecords
  };
}
function clamp(v, min, max){ return Math.max(min, Math.min(max, Number(v || 0))); }

function render(){
  document.body.dataset.theme = state.settings.theme;
  $("lightModeBtn")?.classList.toggle("active", state.settings.theme === "light");
  $("darkModeBtn")?.classList.toggle("active", state.settings.theme === "dark");

  const c = calc();
  renderMainCards(c);
  $("monthSpent").textContent = money(c.monthSpent);
  $("monthRemaining").textContent = money(c.monthRemaining);
  $("monthSaved").textContent = money(c.monthSaved);
  $("monthRepaid").textContent = money(c.monthRepaid);
  $("summaryHint").textContent = c.hasMonthlyRecords
    ? "本月已花、本月剩餘、本月已存、本月已還"
    : "尚無本月紀錄，請從下方新增收入、支出、存錢或還債";
  fillSettingsForm();

  if(!$("detailSheet").classList.contains("hidden")) renderDetail(currentDetailMode);
}

function renderMainCards(c){
  const debtDaysLabel = c.debtDays > 0 ? c.debtDays : "-";
  const savingTargetLabel = c.savingTarget > 0 ? plainMoney(c.savingTarget) : "請設定";
  const savingGapLabel = c.savingTarget > 0 ? plainMoney(c.savingGap) : "-";

  const debtCard = `
    <article class="main-card glass debt-card">
      <div class="card-head">
        <div class="card-title"><span class="badge">−</span><h2>還剩負債</h2></div>
        <button class="chev-btn" data-detail="debt" aria-label="查看還債紀錄">›</button>
      </div>
      <div class="big-money">${Math.round(c.debtRemaining).toLocaleString("zh-TW")}<small>元</small></div>
      <div class="progress-bar"><div class="progress-fill" style="width:${c.debtCleared}%"></div></div>
      <div class="card-meta">
        <div class="meta-item"><span>無債倒數</span> <b>${debtDaysLabel}</b> 天</div>
        <div class="meta-item"><span>已清除</span> <b>${pct(c.debtCleared)}</b></div>
      </div>
    </article>`;

  const savingCard = `
    <article class="main-card glass saving-card">
      <div class="card-head">
        <div class="card-title"><span class="badge">◎</span><h2>已存下來</h2></div>
        <button class="chev-btn" data-detail="saving" aria-label="查看存錢紀錄">›</button>
      </div>
      <div class="big-money">${Math.round(c.savingsTotal).toLocaleString("zh-TW")}<small>元</small></div>
      <div class="progress-bar"><div class="progress-fill" style="width:${c.savingProgress}%"></div></div>
      <div class="card-meta">
        <div class="meta-item"><span>目標</span> <b>${savingTargetLabel}</b></div>
        <div class="meta-item"><span>還差</span> <b>${savingGapLabel}</b></div>
      </div>
    </article>`;

  $("mainCards").innerHTML = state.settings.cardOrder === "saving-first" ? savingCard + debtCard : debtCard + savingCard;
  document.querySelectorAll("[data-detail]").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      openDetail(btn.dataset.detail);
    });
  });
}

function fillSettingsForm(){
  const s = state.settings;
  if(!$("cardOrder")) return;
  $("cardOrder").value = s.cardOrder;
  $("baseSavings").value = s.baseSavings;
  $("savingTarget").value = s.savingTarget;
  $("debtOriginal").value = s.debtOriginal;
  $("debtRemainingBase").value = s.debtRemainingBase;
  $("monthlyBudget").value = s.monthlyBudget;
  $("monthlyRepayPlan").value = s.monthlyRepayPlan;
}

function openSheet(id){ $(id).classList.remove("hidden"); }
function closeSheet(id){ $(id).classList.add("hidden"); if(id !== "entrySheet") render(); }

function closeEntrySheet(cancelled = true){
  closeSheet("entrySheet");
  if(cancelled && returnToDetailAfterEdit){
    openDetail(returnToDetailAfterEdit);
  }
  returnToDetailAfterEdit = null;
}

function setupEntry(type, record = null, returnMode = null){
  returnToDetailAfterEdit = record ? returnMode : null;
  $("editingRecordId").value = record?.id || "";
  setEntryType(record?.type || type);
  $("entryDate").value = record?.date || todayISO();
  $("entryAmount").value = record?.amount || "";
  $("entryNote").value = record?.note || "";
  $("customCategory").value = "";

  const cat = record?.category || categories[record?.type || type][0];
  setCategory(cat);

  $("entryTitle").textContent = record ? `編輯${typeLabel(record.type)}` : `新增${typeLabel(type)}`;
  $("entrySub").textContent = record ? "修改後按完成，系統會自動更新首頁與明細。" : "金額、分類、儲存；越快越能持續。";
  $("saveEntryBtn").textContent = record ? "完成修改" : "儲存";
  openSheet("entrySheet");
  setTimeout(() => $("entryAmount").focus(), 120);
}

function setEntryType(type){
  $("entryType").value = type;
  document.querySelectorAll("[data-type-tab]").forEach(btn => btn.classList.toggle("active", btn.dataset.typeTab === type));
  renderCategoryChips(type);
  if(!$("editingRecordId").value){
    $("entryTitle").textContent = `新增${typeLabel(type)}`;
  }
  updateContextHint();
}

function renderCategoryChips(type){
  const list = categories[type] || [];
  const top = list.slice(0, 6);
  $("categoryChips").innerHTML = top.map(cat => `<button class="chip" type="button" data-category="${escapeAttr(cat)}">${escapeHtml(cat)}</button>`).join("");
  $("entryCategorySelect").innerHTML = list.map(cat => `<option value="${escapeAttr(cat)}">${escapeHtml(cat)}</option>`).join("");
  document.querySelectorAll("[data-category]").forEach(btn => btn.addEventListener("click", () => setCategory(btn.dataset.category)));
  setCategory(list[0] || "");
}

function setCategory(cat){
  if([...$("entryCategorySelect").options].some(o => o.value === cat)){
    $("entryCategorySelect").value = cat;
    $("customCategory").value = "";
  }else{
    $("customCategory").value = cat;
  }
  document.querySelectorAll("[data-category]").forEach(btn => btn.classList.toggle("active", btn.dataset.category === cat));
  updateContextHint();
}

function getSelectedCategory(){
  return $("customCategory").value.trim() || $("entryCategorySelect").value || "";
}

function updateContextHint(){
  const hint = $("repayCardHint");
  if(!hint) return;
  const shouldShow = $("entryType").value === "repay" && getSelectedCategory() === "信用卡";
  hint.classList.toggle("hidden", !shouldShow);
}

function saveEntry(){
  const amount = Number($("entryAmount").value || 0);
  if(!amount || amount <= 0){
    toast("請輸入大於 0 的金額");
    return;
  }

  const id = $("editingRecordId").value;
  const data = {
    type: $("entryType").value,
    date: $("entryDate").value || todayISO(),
    amount,
    category: getSelectedCategory(),
    note: $("entryNote").value.trim(),
    updatedAt: nowISO()
  };

  let message = "資料已更新";
  if(id){
    const idx = state.records.findIndex(r => r.id === id);
    if(idx >= 0) state.records[idx] = {...state.records[idx], ...data};
    message = "修改完成，資料已更新";
  }else{
    state.records.push({id: makeId(), ...data, createdAt: nowISO()});
    message = `${typeLabel(data.type)}已儲存，資料已更新`;
  }

  saveState();
  const modeToReopen = returnToDetailAfterEdit;
  closeSheet("entrySheet");
  returnToDetailAfterEdit = null;
  render();

  if(modeToReopen){
    openDetail(modeToReopen);
  }
  toast(message);
}

function makeId(){
  if(window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return String(Date.now()) + "-" + Math.random().toString(16).slice(2);
}

function saveSettings(){
  state.settings = {
    ...state.settings,
    cardOrder: $("cardOrder").value,
    baseSavings: Number($("baseSavings").value || 0),
    savingTarget: Number($("savingTarget").value || 0),
    debtOriginal: Number($("debtOriginal").value || 0),
    debtRemainingBase: Number($("debtRemainingBase").value || 0),
    monthlyBudget: Number($("monthlyBudget").value || 0),
    monthlyRepayPlan: Number($("monthlyRepayPlan").value || 0)
  };
  saveState();
  closeSheet("settingsSheet");
  render();
  toast("設定已更新");
}

function toggleTheme(){
  state.settings.theme = state.settings.theme === "light" ? "dark" : "light";
  saveState();
  render();
  toast(state.settings.theme === "light" ? "已切換淺色透明" : "已切換深色高級");
}
function toggleOrder(){
  state.settings.cardOrder = state.settings.cardOrder === "debt-first" ? "saving-first" : "debt-first";
  saveState();
  render();
  toast(state.settings.cardOrder === "debt-first" ? "已切換：還債優先" : "已切換：存錢優先");
}

function openDetail(mode){
  currentDetailMode = mode;
  renderDetail(mode);
  openSheet("detailSheet");
}

function renderDetail(mode){
  const c = calc();
  const cfg = {
    debt: {title:"還債與負債紀錄", sub:"查看還債紀錄，可直接編輯或刪除。", types:["repay"]},
    saving: {title:"存錢紀錄", sub:"查看所有存錢紀錄，可直接編輯或刪除。", types:["saving"]},
    summary: {title:"本月摘要與紀錄", sub:"本月收入、支出、存錢、還債總覽。", types:["income","expense","saving","repay"], monthOnly:true}
  }[mode] || {title:"明細紀錄", sub:"可編輯或刪除紀錄。", types:["income","expense","saving","repay"]};

  $("detailTitle").textContent = cfg.title;
  $("detailSub").textContent = cfg.sub;

  const stats = mode === "debt"
    ? [["還剩負債", money(c.debtRemaining)], ["累積已還", money(sumRecords("repay"))]]
    : mode === "saving"
      ? [["已存下來", money(c.savingsTotal)], ["目標進度", pct(c.savingProgress)]]
      : [
          ["本月已花", money(c.monthSpent)],
          ["本月剩餘", money(c.monthRemaining)],
          ["本月已存", money(c.monthSaved)],
          ["本月已還", money(c.monthRepaid)],
          [c.monthOverspent > 0 ? "本月已超支" : "今日建議上限", c.monthOverspent > 0 ? money(c.monthOverspent) : money(c.todaySuggestedLimit)]
        ];
  $("detailStats").innerHTML = stats.map(s => `<div class="stat-pill"><span>${s[0]}</span><b>${s[1]}</b></div>`).join("");

  let records = state.records.filter(r => cfg.types.includes(r.type));
  if(cfg.monthOnly) records = records.filter(isThisMonth);
  records.sort((a,b)=> (b.date || "").localeCompare(a.date || "") || (b.createdAt || "").localeCompare(a.createdAt || ""));

  const box = $("detailRecords");
  if(!records.length){
    box.className = "detail-records empty";
    box.textContent = mode === "summary" ? "尚無本月紀錄。初始設定金額不列入本月摘要，請從下方新增收入、支出、存錢或還債。" : "目前沒有紀錄。";
    return;
  }

  box.className = "detail-records";
  box.innerHTML = records.map(r => `
    <div class="detail-record record-${r.type}">
      <div class="dr-main">
        <b>${typeLabel(r.type)}｜${escapeHtml(r.category || "未分類")}</b>
        <small>${r.date}${r.note ? "｜" + escapeHtml(r.note) : ""}</small>
      </div>
      <div class="dr-amount">${recordSign(r.type)}${money(r.amount).replace("NT$ ","")}</div>
      <div class="dr-actions">
        <button type="button" data-edit="${r.id}">編輯</button>
        <button type="button" class="delete" data-delete="${r.id}">刪除</button>
      </div>
    </div>`).join("");

  document.querySelectorAll("[data-edit]").forEach(btn => {
    btn.addEventListener("click", () => {
      const record = state.records.find(x => x.id === btn.dataset.edit);
      if(!record) return;
      closeSheet("detailSheet");
      setupEntry(record.type, record, currentDetailMode);
    });
  });
  document.querySelectorAll("[data-delete]").forEach(btn => btn.addEventListener("click", () => deleteRecord(btn.dataset.delete)));
}

function deleteRecord(id){
  if(!confirm("確定刪除這筆紀錄？")) return;
  state.records = state.records.filter(r => r.id !== id);
  saveState();
  render();
  renderDetail(currentDetailMode);
  toast("刪除完成，資料已更新");
}

function exportJson(){
  downloadFile(`好額人_完整備份_${dateStamp()}.json`, JSON.stringify(state, null, 2), "application/json;charset=utf-8");
  toast("已匯出 JSON");
}

function importJsonFile(file){
  if(!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try{
      const next = normalizeState(JSON.parse(reader.result));
      if(!confirm("匯入備份會覆蓋目前本機資料，確定繼續？")) return;
      state = next;
      saveState();
      closeSheet("exportSheet");
      render();
      toast("JSON 備份已匯入");
    }catch(e){
      toast("匯入失敗，檔案格式不正確");
    }
  };
  reader.readAsText(file, "utf-8");
}

function exportCsv(){
  const header = ["日期","動作","分類","金額","備註","建立時間","修改時間"];
  const rows = state.records.map(r => [r.date, typeLabel(r.type), r.category || "", r.amount, r.note || "", r.createdAt || "", r.updatedAt || ""]);
  const csv = [header, ...rows].map(row => row.map(csvCell).join(",")).join("\n");
  downloadFile(`好額人_交易明細_${dateStamp()}.csv`, "\ufeff" + csv, "text/csv;charset=utf-8");
  toast("已匯出 CSV");
}

function exportHtmlReport(){
  const c = calc();
  const html = buildReportHtml(dateStamp(), c, aggregateByCategory("expense", isThisMonth), aggregateByCategory("income", isThisMonth));
  downloadFile(`好額人_視覺報表_${dateStamp()}.html`, html, "text/html;charset=utf-8");
  toast("已匯出 HTML 報表");
}

function aggregateByCategory(type, filterFn){
  const map = new Map();
  state.records.filter(r => r.type === type && filterFn(r)).forEach(r => {
    const key = r.category || "未分類";
    map.set(key, (map.get(key) || 0) + Number(r.amount || 0));
  });
  return [...map.entries()].map(([category, amount]) => ({category, amount})).sort((a,b)=>b.amount-a.amount);
}

function buildReportHtml(stamp, c, expenseRows, incomeRows){
  const rowsHtml = state.records
    .slice().sort((a,b)=> (b.date || "").localeCompare(a.date || ""))
    .map(r => `<tr><td>${escapeHtml(r.date)}</td><td>${typeLabel(r.type)}</td><td>${escapeHtml(r.category || "")}</td><td>${Math.round(r.amount).toLocaleString("zh-TW")}</td><td>${escapeHtml(r.note || "")}</td></tr>`).join("");
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>好額人視覺報表 ${stamp}</title>
  <style>body{font-family:-apple-system,BlinkMacSystemFont,"Noto Sans TC","Microsoft JhengHei",sans-serif;margin:0;background:#f4f8fb;color:#13233f;padding:22px}.wrap{max-width:980px;margin:auto}.hero,.card,table{background:white;border-radius:24px;box-shadow:0 14px 40px rgba(35,55,90,.10)}.hero{padding:24px}h1{margin:0 0 4px;font-size:32px}.muted{color:#66748c}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:18px 0}.card{padding:18px;margin-top:16px}.card span{color:#66748c;font-weight:700}.card b{display:block;font-size:26px;margin-top:8px}.charts{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}.bar{height:12px;background:#e9eef5;border-radius:99px;overflow:hidden;margin:7px 0 12px}.fill{height:100%;background:linear-gradient(90deg,#2366e8,#35c88a)}table{width:100%;border-collapse:collapse;overflow:hidden}td,th{padding:11px;border-bottom:1px solid #edf1f6;text-align:left}th{background:#f9fbfd}</style>
  </head><body><div class="wrap"><div class="hero"><h1>好額人視覺報表</h1><p class="muted">報表日期：${stamp}｜資料來自本機匯出</p><div class="grid">
  ${reportCard("本月已花", money(c.monthSpent))}
  ${reportCard("本月剩餘", money(c.monthRemaining))}
  ${reportCard(c.monthOverspent > 0 ? "本月已超支" : "今日建議上限", c.monthOverspent > 0 ? money(c.monthOverspent) : money(c.todaySuggestedLimit))}
  ${reportCard("本月收入", money(c.monthIncome))}
  ${reportCard("本月已存", money(c.monthSaved))}
  ${reportCard("本月已還", money(c.monthRepaid))}
  ${reportCard("目前已存", money(c.savingsTotal))}
  ${reportCard("還剩負債", money(c.debtRemaining))}
  </div></div><div class="charts">${categoryBlock("支出分類結構", expenseRows)}${categoryBlock("收入來源結構", incomeRows)}</div>
  <h2>交易明細</h2><table><thead><tr><th>日期</th><th>動作</th><th>分類</th><th>金額</th><th>備註</th></tr></thead><tbody>${rowsHtml || "<tr><td colspan='5'>尚無紀錄</td></tr>"}</tbody></table></div></body></html>`;
}
function reportCard(label, value){ return `<div class="card"><span>${label}</span><b>${value}</b></div>`; }
function categoryBlock(title, rows){
  const total = rows.reduce((a,r)=>a+r.amount,0);
  if(!rows.length) return `<div class="card"><h2>${title}</h2><p class="muted">本月尚無資料。</p></div>`;
  return `<div class="card"><h2>${title}</h2>${rows.map(r => {
    const p = total ? Math.round(r.amount/total*100) : 0;
    return `<div><b style="font-size:18px">${escapeHtml(r.category)}｜${money(r.amount)}｜${p}%</b><div class="bar"><div class="fill" style="width:${p}%"></div></div></div>`;
  }).join("")}</div>`;
}

function clearData(){
  if(!confirm("確定要清空所有紀錄？設定會保留。")) return;
  state.records = [];
  saveState();
  render();
  closeSheet("settingsSheet");
  toast("紀錄已清空，資料已更新");
}

function csvCell(v){ return `"${String(v ?? "").replaceAll('"','""')}"`; }
function downloadFile(filename, content, type){
  const blob = new Blob([content], {type});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}
function toast(msg){
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => t.classList.add("hidden"), 1800);
}
function typeLabel(type){ return {income:"收入", expense:"支出", saving:"存錢", repay:"還債"}[type] || "紀錄"; }
function recordSign(type){ return {income:"+", expense:"-", saving:"+", repay:"-"}[type] || ""; }
function dateStamp(){
  const d = new Date();
  const pad = n => String(n).padStart(2,"0");
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
}
function escapeHtml(str){
  return String(str).replace(/[&<>"']/g, s => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[s]));
}
function escapeAttr(str){ return escapeHtml(str).replaceAll('"',"&quot;"); }

function bind(){
  document.querySelectorAll("[data-open-type]").forEach(btn => btn.addEventListener("click", () => setupEntry(btn.dataset.openType)));
  document.querySelectorAll("[data-close]").forEach(btn => btn.addEventListener("click", () => closeSheet(btn.dataset.close)));
  $("entryCloseBtn").addEventListener("click", () => closeEntrySheet(true));
  document.querySelectorAll("[data-type-tab]").forEach(btn => btn.addEventListener("click", () => setEntryType(btn.dataset.typeTab)));
  $("entryCategorySelect").addEventListener("change", () => setCategory($("entryCategorySelect").value));
  $("customCategory").addEventListener("input", updateContextHint);
  $("saveEntryBtn").addEventListener("click", saveEntry);
  $("settingsBtn").addEventListener("click", () => openSheet("settingsSheet"));
  $("themeBtn").addEventListener("click", toggleTheme);
  $("orderBtn").addEventListener("click", toggleOrder);
  $("exportBtn").addEventListener("click", () => openSheet("exportSheet"));
  $("exportJsonBtn").addEventListener("click", exportJson);
  $("importJsonBtn").addEventListener("click", () => $("importJsonInput").click());
  $("importJsonInput").addEventListener("change", e => importJsonFile(e.target.files[0]));
  $("exportCsvBtn").addEventListener("click", exportCsv);
  $("exportHtmlBtn").addEventListener("click", exportHtmlReport);
  $("saveSettingsBtn").addEventListener("click", saveSettings);
  $("clearBtn").addEventListener("click", clearData);
  $("summaryCard").addEventListener("click", e => { if(!e.target.closest("button")) openDetail("summary"); });
  document.querySelectorAll("[data-theme-choice]").forEach(btn => btn.addEventListener("click", () => {
    state.settings.theme = btn.dataset.themeChoice;
    saveState();
    render();
  }));
  ["settingsSheet","exportSheet","detailSheet"].forEach(id => $(id).addEventListener("click", e => { if(e.target.id === id) closeSheet(id); }));
  $("entrySheet").addEventListener("click", e => { if(e.target.id === "entrySheet") closeEntrySheet(true); });
  window.addEventListener("pageshow", render);
  document.addEventListener("visibilitychange", () => { if(!document.hidden) render(); });
}

bind();
render();
