import { useState, useEffect, useMemo, useCallback } from "react";
import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, onAuthStateChanged } from "firebase/auth";
import {
  getFirestore, collection, doc, setDoc, deleteDoc, onSnapshot, serverTimestamp
} from "firebase/firestore";
import {
  Utensils, Settings, Download, ChevronLeft, ChevronRight,
  CheckCircle, X, Plus, Trash2, Users, KeyRound, ChevronDown,
  AlertCircle, Check, RotateCcw, Clock, LogOut, FileText,
  UserPlus, CalendarDays, Ban, ShieldCheck, Building2, Megaphone
} from "lucide-react";

const firebaseConfig = {
  apiKey: "AIzaSyCxNNjZ1VM4uSoALpfxpBCHVWWshbKqQo0",
  authDomain: "bento-app-842a0.firebaseapp.com",
  projectId: "bento-app-842a0",
  storageBucket: "bento-app-842a0.firebasestorage.app",
  messagingSenderId: "381045544922",
  appId: "1:381045544922:web:193bdcf74c55301e5192e3",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const APP_ID = "bento-order-app";

const DEFAULT_MENU_ITEMS = [
  { id: 1, name: "日替わり弁当", price: 500, emoji: "🍱" },
  { id: 2, name: "唐揚げ弁当",   price: 550, emoji: "🍗" },
  { id: 3, name: "幕の内弁当",   price: 650, emoji: "🍱" },
  { id: 4, name: "焼き魚弁当",   price: 600, emoji: "🐟" },
];
const DEFAULT_USERS = ["佐藤", "鈴木", "高橋", "田中", "伊藤"];
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
const MENU_EMOJIS = ["🍱", "🍗", "🐟", "🥗", "🍛", "🍜", "🥩", "🍣", "🥪", "🍚"];
const ACCENTS = [
  { bg: "bg-orange-50", border: "border-orange-500", text: "text-orange-700", fill: "bg-orange-500" },
  { bg: "bg-yellow-50", border: "border-yellow-500", text: "text-yellow-700", fill: "bg-yellow-500" },
  { bg: "bg-blue-50",   border: "border-blue-500",   text: "text-blue-700",   fill: "bg-blue-500"   },
  { bg: "bg-green-50",  border: "border-green-500",  text: "text-green-700",  fill: "bg-green-500"  },
  { bg: "bg-pink-50",   border: "border-pink-500",   text: "text-pink-700",   fill: "bg-pink-500"   },
  { bg: "bg-purple-50", border: "border-purple-500", text: "text-purple-700", fill: "bg-purple-500" },
];
const FIXED_HOLIDAYS = {
  "01-01": "元日", "02-11": "建国記念の日", "02-23": "天皇誕生日",
  "04-29": "昭和の日", "05-03": "憲法記念日", "05-04": "みどりの日",
  "05-05": "こどもの日", "08-11": "山の日", "11-03": "文化の日", "11-23": "勤労感謝の日",
};

const hashPass = (str) => {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h) + str.charCodeAt(i);
  return (h >>> 0).toString(16);
};
const DEFAULT_PASS_HASH = hashPass("1234");
const DEFAULT_CONFIG = {
  cutoffTime: "08:30", cutoffDay: "current", siteName: "", noticeText: "",
  menuItems: DEFAULT_MENU_ITEMS, users: DEFAULT_USERS,
  allowSaturday: false, allowSunday: false, allowHolidays: false,
  blockedDates: [], adminPasswordHash: DEFAULT_PASS_HASH,
};

const formatDate = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};
const todayStr = () => formatDate(new Date());
const getAccent = (id) => ACCENTS[(id - 1) % ACCENTS.length];
const getHolidayName = (dateStr) => FIXED_HOLIDAYS[dateStr.slice(5)] || null;

const getCutoffDateTime = (targetDateStr, config) => {
  const isPrevDay = config.cutoffDay === "prev";
  const [h, m] = (config.cutoffTime || "08:30").split(":").map(Number);
  const cutoff = new Date(targetDateStr + "T00:00:00");
  if (isPrevDay) cutoff.setDate(cutoff.getDate() - 1);
  cutoff.setHours(h, m, 0, 0);
  return cutoff;
};

const checkIsLocked = (targetDateStr, config) => {
  if (targetDateStr < todayStr()) return true;
  return new Date() > getCutoffDateTime(targetDateStr, config);
};

const isDayBlocked = (dateStr, config) => {
  const day = new Date(dateStr + "T00:00:00").getDay();
  if (getHolidayName(dateStr) && !config.allowHolidays) return true;
  if (day === 6 && !config.allowSaturday) return true;
  if (day === 0 && !config.allowSunday) return true;
  if (config.blockedDates?.includes(dateStr)) return true;
  return false;
};

const useToast = () => {
  const [toasts, setToasts] = useState([]);
  const show = useCallback((msg, type = "success") => {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3000);
  }, []);
  return { toasts, show };
};

const Toast = ({ toasts }) => (
  <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 w-full max-w-xs pointer-events-none">
    {toasts.map(t => (
      <div key={t.id} className={`flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg text-white text-sm font-bold ${t.type === "error" ? "bg-red-600" : t.type === "info" ? "bg-slate-800" : "bg-emerald-600"}`}>
        {t.type === "error" ? <AlertCircle size={16} /> : <Check size={16} />}{t.msg}
      </div>
    ))}
  </div>
);

const ClockBanner = ({ config, targetDateStr, isLocked }) => {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const countdown = useMemo(() => {
    if (isLocked) return null;
    const diff = getCutoffDateTime(targetDateStr, config) - now;
    if (diff <= 0) return null;
    const hours = Math.floor(diff / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    const secs = Math.floor((diff % 60000) / 1000);
    if (hours >= 24) { const days = Math.floor(hours / 24); return `${days}日と ${String(hours%24).padStart(2,"0")}:${String(mins).padStart(2,"0")}:${String(secs).padStart(2,"0")}`; }
    if (hours > 0) return `${hours}:${String(mins).padStart(2,"0")}:${String(secs).padStart(2,"0")}`;
    return `${mins}:${String(secs).padStart(2,"0")}`;
  }, [now, config, targetDateStr, isLocked]);
  return (
    <div className="bg-slate-900 rounded-2xl p-5 mb-4 shadow-xl text-white relative overflow-hidden">
      <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/10 blur-3xl rounded-full -mr-16 -mt-16" />
      <div className="flex justify-between items-center relative z-10">
        <div>
          <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">現在時刻</div>
          <div className="text-2xl font-black flex items-baseline gap-2">{now.getMonth()+1}/{now.getDate()}<span className="text-blue-400 text-lg">({WEEKDAYS[now.getDay()]})</span></div>
          <div className="text-xl font-bold text-slate-400 tabular-nums">{now.toLocaleTimeString("ja-JP",{hour12:false})}</div>
        </div>
        <div className="text-right shrink-0 ml-2">
          {countdown ? (
            <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl px-3 py-2 min-w-[110px]">
              <div className="text-[10px] text-amber-500 font-black mb-1 text-center">締め切りまで</div>
              <div className={`font-black text-amber-500 tabular-nums flex items-center justify-center gap-1 ${countdown.includes("日と")?"text-sm":"text-xl"}`}>
                <Clock size={16} className="shrink-0"/><span className="whitespace-nowrap">{countdown}</span>
              </div>
            </div>
          ) : (
            <div className="bg-red-600 border-2 border-red-500 rounded-xl px-5 py-3 shadow-lg shadow-red-600/20">
              <div className="text-xs text-red-100 font-black mb-0.5 text-center leading-none">注文受付</div>
              <div className="text-3xl font-black text-white text-center leading-none tracking-tighter">終了</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const CalendarModal = ({ isOpen, onClose, selectedDate, onSelectDate, orders, config }) => {
  const [viewDate, setViewDate] = useState(new Date(selectedDate + "T00:00:00"));
  const calendarDays = useMemo(() => {
    const year = viewDate.getFullYear(), month = viewDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay(), lastDate = new Date(year, month+1, 0).getDate();
    const days = [];
    for (let i = 0; i < firstDay; i++) days.push(null);
    for (let i = 1; i <= lastDate; i++) days.push(new Date(year, month, i));
    return days;
  }, [viewDate]);
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-40 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <button onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth()-1, 1))} className="p-2 hover:bg-slate-100 rounded-full"><ChevronLeft size={20}/></button>
          <h2 className="text-lg font-black">{viewDate.getFullYear()}年 {viewDate.getMonth()+1}月</h2>
          <button onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth()+1, 1))} className="p-2 hover:bg-slate-100 rounded-full"><ChevronRight size={20}/></button>
        </div>
        <div className="grid grid-cols-7 gap-1 mb-2">
          {WEEKDAYS.map((w,i) => <div key={w} className={`text-center text-[10px] font-black uppercase tracking-widest ${i===0?"text-red-500":i===6?"text-blue-500":"text-slate-400"}`}>{w}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {calendarDays.map((date, idx) => {
            if (!date) return <div key={`e-${idx}`}/>;
            const dStr = formatDate(date), isSelected = dStr === selectedDate, isToday = dStr === todayStr();
            const count = orders.filter(o => o.date === dStr).length;
            const holName = getHolidayName(dStr), isBlocked = isDayBlocked(dStr, config);
            return (
              <button key={dStr} onClick={() => { onSelectDate(dStr); onClose(); }}
                className={`aspect-square flex flex-col items-center justify-center rounded-xl relative transition-all ${isSelected?"bg-blue-600 text-white shadow-lg":isToday?"bg-blue-50 text-blue-600 font-bold":isBlocked?"bg-slate-50 text-slate-300":"hover:bg-slate-50"}`}>
                <span className={`text-xs font-bold ${holName&&!isSelected?"text-red-500":""}`}>{date.getDate()}</span>
                {isBlocked&&!isSelected&&<span className="text-[7px] font-black text-slate-300 absolute top-1 right-1">休</span>}
                {count>0&&<span className={`text-[8px] font-black mt-0.5 px-1 rounded-full ${isSelected?"bg-white text-blue-600":"bg-orange-500 text-white"}`}>{count}</span>}
              </button>
            );
          })}
        </div>
        <button onClick={onClose} className="w-full mt-6 py-3 bg-slate-100 text-slate-600 font-black rounded-2xl hover:bg-slate-200 transition-colors">閉じる</button>
      </div>
    </div>
  );
};

const MenuCard = ({ menu, orders, onOrder, onCancel, disabled }) => {
  const accent = getAccent(menu.id), count = orders.length;
  return (
    <div className={`bg-white rounded-2xl border-2 mb-3 overflow-hidden transition-all duration-200 ${count>0?accent.border:"border-slate-100"}`}>
      <div className={`p-4 flex items-center justify-between ${count>0?accent.bg:"bg-slate-50/50"}`}>
        <div className="flex items-center gap-4">
          <div className="text-3xl">{menu.emoji}</div>
          <div><div className="font-black text-slate-800">{menu.name}</div><div className={`text-sm font-bold ${accent.text}`}>¥{menu.price.toLocaleString()}</div></div>
        </div>
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-lg ${count>0?`${accent.fill} text-white`:"bg-slate-200 text-slate-500"}`}>{count}</div>
          {!disabled&&<button onClick={() => onOrder(menu.id)} className="w-10 h-10 bg-blue-600 hover:bg-blue-700 text-white rounded-full flex items-center justify-center shadow-lg active:scale-95 transition-transform"><Plus size={20}/></button>}
        </div>
      </div>
      {count>0&&(
        <div className="p-3 flex flex-wrap gap-2 border-t border-slate-50">
          {orders.map(o => (
            <div key={o.userName} className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${accent.bg} ${accent.border} ${accent.text}`}>
              {o.userName}
              {!disabled&&<button onClick={() => onCancel(o.userName)} className="hover:text-red-600"><X size={12} strokeWidth={3}/></button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const OrderModal = ({ menuItems, users, selectedMenuId, onClose, onSubmit, onRegister, ordersForDate }) => {
  const [selectedUser, setSelectedUser] = useState(""), [isNew, setIsNew] = useState(false), [newName, setNewName] = useState("");
  const menu = menuItems.find(m => m.id === selectedMenuId), accent = getAccent(menu?.id||1);
  const alreadyOrdered = ordersForDate.map(o => o.userName);
  const handleConfirm = () => { const n = isNew ? newName.trim() : selectedUser; if (!n) return; if (isNew) onRegister(n); onSubmit(n, selectedMenuId); };
  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center">
      <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl">
        <div className="w-12 h-1.5 bg-slate-200 rounded-full mx-auto mb-6 sm:hidden"/>
        <div className="flex justify-between items-start mb-6">
          <div>
            <h2 className="text-xl font-black text-slate-900">注文を確定する</h2>
            <div className="flex items-center gap-2 mt-2"><span className="text-2xl">{menu?.emoji}</span><span className="font-bold text-slate-600">{menu?.name}</span><span className={`text-sm font-black ${accent.text}`}>¥{menu?.price.toLocaleString()}</span></div>
          </div>
          <button onClick={onClose} className="p-2 bg-slate-100 rounded-full text-slate-400 hover:text-slate-600"><X size={20}/></button>
        </div>
        <div className="space-y-4 mb-8">
          {!isNew ? (
            <>
              <div className="space-y-2">
                <label className="text-xs font-black text-slate-400 uppercase tracking-wider">お名前を選択</label>
                <select value={selectedUser} onChange={e => setSelectedUser(e.target.value)} className="w-full p-4 bg-slate-50 border-2 border-slate-100 rounded-2xl font-bold focus:border-blue-500 outline-none appearance-none">
                  <option value="">名前を選択してください</option>
                  {users.map(u => <option key={u} value={u} disabled={alreadyOrdered.includes(u)}>{u}{alreadyOrdered.includes(u)?" (注文済)":""}</option>)}
                </select>
              </div>
              <button onClick={() => setIsNew(true)} className="flex items-center gap-2 text-blue-600 text-sm font-bold hover:underline"><UserPlus size={16}/> リストにない場合（新規登録）</button>
            </>
          ) : (
            <>
              <div className="space-y-2">
                <label className="text-xs font-black text-slate-400 uppercase tracking-wider">新規お名前入力</label>
                <input autoFocus type="text" placeholder="お名前を入力" value={newName} onChange={e => setNewName(e.target.value)} className="w-full p-4 bg-slate-50 border-2 border-slate-100 rounded-2xl font-bold focus:border-blue-500 outline-none"/>
              </div>
              <button onClick={() => setIsNew(false)} className="text-slate-400 text-sm font-bold hover:text-slate-600">← 既存リストから選択</button>
            </>
          )}
        </div>
        <button onClick={handleConfirm} disabled={(!isNew&&!selectedUser)||(isNew&&!newName.trim())} className="w-full py-4 bg-blue-600 disabled:bg-slate-200 text-white font-black rounded-2xl shadow-xl active:scale-[0.98] transition-all">
          {isNew?"登録して注文":"注文を確定"}
        </button>
      </div>
    </div>
  );
};

const AdminPanel = ({ config, onSave, orders, onLock, showToast }) => {
  const [activeSubTab, setActiveSubTab] = useState("stats");
  const [localConfig, setLocalConfig] = useState(config);
  const [newPassword, setNewPassword] = useState(""), [newUserInput, setNewUserInput] = useState(""), [blockedDateInput, setBlockedDateInput] = useState("");
  useEffect(() => { setLocalConfig(config); }, [config]);
  const save = (next) => { setLocalConfig(next); onSave(next); };

  const stats = useMemo(() => {
    const todayOrders = orders.filter(o => o.date === todayStr());
    const totalRevenue = todayOrders.reduce((sum, o) => { const menu = config.menuItems.find(m => m.id === o.menuId); return sum + (menu?.price||0); }, 0);
    const menuStats = config.menuItems.map(m => ({ ...m, count: todayOrders.filter(o => o.menuId === m.id).length })).filter(s => s.count > 0);
    return { count: todayOrders.length, revenue: totalRevenue, menuStats };
  }, [orders, config.menuItems]);

  const handleDownloadCSV = () => {
    const rows = orders.map(o => { const menu = config.menuItems.find(m => m.id === o.menuId); return [o.date, o.userName, menu?.name||"?", menu?.price||0].join(","); });
    const csv = ["Date,User,Menu,Price", ...rows].join("\n");
    const blob = new Blob(["\uFEFF"+csv], {type:"text/csv;charset=utf-8;"});
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = `bento_${todayStr()}.csv`; document.body.appendChild(a); a.click(); document.body.removeChild(a);
    showToast("CSVを出力しました");
  };

  const tabs = [
    {id:"stats",label:"集計",icon:<FileText size={14}/>},{id:"users",label:"メンバー",icon:<Users size={14}/>},
    {id:"menus",label:"メニュー",icon:<Utensils size={14}/>},{id:"blocked",label:"休業日",icon:<Ban size={14}/>},
    {id:"settings",label:"設定",icon:<Settings size={14}/>},{id:"password",label:"パス",icon:<ShieldCheck size={14}/>},
  ];

  return (
    <div className="p-4 pb-24">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-black text-slate-900">管理者ダッシュボード</h1>
        <button onClick={onLock} className="p-2 bg-slate-100 rounded-xl text-slate-500 hover:bg-slate-200"><LogOut size={20}/></button>
      </div>
      <div className="flex gap-1 mb-6 bg-slate-100 p-1 rounded-2xl overflow-x-auto">
        {tabs.map(t => <button key={t.id} onClick={() => setActiveSubTab(t.id)} className={`flex items-center gap-1 px-3 py-2 rounded-xl text-[11px] font-black whitespace-nowrap transition-all ${activeSubTab===t.id?"bg-white text-blue-600 shadow-sm":"text-slate-500"}`}>{t.icon} {t.label}</button>)}
      </div>

      {activeSubTab==="stats"&&(
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm"><div className="text-[10px] font-black text-slate-400 uppercase mb-1">本日の総数</div><div className="text-3xl font-black">{stats.count}<span className="text-sm font-bold text-slate-400 ml-1">食</span></div></div>
            <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm"><div className="text-[10px] font-black text-slate-400 uppercase mb-1">売上予測</div><div className="text-2xl font-black text-emerald-600">¥{stats.revenue.toLocaleString()}</div></div>
          </div>
          <div className="bg-slate-900 rounded-3xl p-6 text-white">
            <h3 className="text-sm font-black text-slate-400 uppercase mb-4 tracking-widest">メニュー別内訳</h3>
            {stats.menuStats.length>0?stats.menuStats.map(s=><div key={s.id} className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2"><span className="font-bold text-sm">{s.emoji} {s.name}</span><span className="font-black text-xl">{s.count}<span className="text-xs text-slate-500 ml-1">個</span></span></div>):<div className="text-center py-4 text-slate-500 font-bold text-sm">データなし</div>}
          </div>
          <button onClick={handleDownloadCSV} className="w-full py-4 bg-emerald-600 text-white font-black rounded-2xl flex items-center justify-center gap-2 shadow-lg active:scale-95 transition-transform"><Download size={20}/> CSV形式で全履歴を出力</button>
        </div>
      )}

      {activeSubTab==="users"&&(
        <div className="bg-white rounded-3xl p-6 border border-slate-100 shadow-sm">
          <div className="flex gap-2 mb-6">
            <input type="text" placeholder="新規メンバー名" value={newUserInput} onChange={e=>setNewUserInput(e.target.value)}
              onKeyDown={e=>{if(e.key==="Enter"&&newUserInput.trim()){save({...localConfig,users:[...localConfig.users,newUserInput.trim()].sort()});setNewUserInput("");showToast("メンバーを追加しました");}}}
              className="flex-1 p-3 bg-slate-50 border-2 border-slate-100 rounded-xl font-bold outline-none focus:border-blue-500"/>
            <button onClick={()=>{if(newUserInput.trim()){save({...localConfig,users:[...localConfig.users,newUserInput.trim()].sort()});setNewUserInput("");showToast("メンバーを追加しました");}}} className="bg-blue-600 text-white px-4 rounded-xl font-black">追加</button>
          </div>
          <div className="grid grid-cols-2 gap-2 max-h-80 overflow-y-auto">
            {localConfig.users.map(u=>(
              <div key={u} className="flex justify-between items-center bg-slate-50 p-3 rounded-xl border border-slate-100">
                <span className="font-bold text-sm">{u}</span>
                <button onClick={()=>{save({...localConfig,users:localConfig.users.filter(x=>x!==u)});showToast("削除しました","info");}} className="text-slate-300 hover:text-red-500"><Trash2 size={14}/></button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeSubTab==="menus"&&(
        <div className="space-y-3">
          {localConfig.menuItems.map(item=>(
            <div key={item.id} className="bg-white p-4 rounded-3xl border border-slate-100 shadow-sm flex items-center gap-3">
              <select value={item.emoji} onChange={e=>save({...localConfig,menuItems:localConfig.menuItems.map(m=>m.id===item.id?{...m,emoji:e.target.value}:m)})} className="p-2 bg-slate-50 rounded-lg text-lg outline-none">
                {MENU_EMOJIS.map(em=><option key={em} value={em}>{em}</option>)}
              </select>
              <input type="text" value={item.name} onChange={e=>setLocalConfig({...localConfig,menuItems:localConfig.menuItems.map(m=>m.id===item.id?{...m,name:e.target.value}:m)})} onBlur={()=>onSave(localConfig)} className="flex-1 font-bold text-sm outline-none bg-transparent border-b border-transparent focus:border-blue-200"/>
              <input type="number" value={item.price} onChange={e=>setLocalConfig({...localConfig,menuItems:localConfig.menuItems.map(m=>m.id===item.id?{...m,price:parseInt(e.target.value)||0}:m)})} onBlur={()=>onSave(localConfig)} className="w-20 text-right font-black text-sm text-blue-600 outline-none"/>
              <button onClick={()=>save({...localConfig,menuItems:localConfig.menuItems.filter(m=>m.id!==item.id)})} className="text-red-300 hover:text-red-500"><Trash2 size={16}/></button>
            </div>
          ))}
          <button onClick={()=>{const newId=localConfig.menuItems.length>0?Math.max(...localConfig.menuItems.map(m=>m.id))+1:1;save({...localConfig,menuItems:[...localConfig.menuItems,{id:newId,name:"新規メニュー",price:500,emoji:"🍱"}]});}} className="w-full py-3 border-2 border-dashed border-slate-200 rounded-2xl text-slate-400 font-bold hover:border-blue-300 hover:text-blue-500 transition-all">+ メニューを追加</button>
        </div>
      )}

      {activeSubTab==="blocked"&&(
        <div className="bg-white rounded-3xl p-6 border border-slate-100 shadow-sm space-y-4">
          <div><h3 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-1">特別休業日の設定</h3><p className="text-[10px] text-slate-500 font-bold">お盆、年末年始など個別に休業としたい日を登録してください。</p></div>
          <div className="flex gap-2">
            <input type="date" value={blockedDateInput} onChange={e=>setBlockedDateInput(e.target.value)} className="flex-1 p-3 bg-slate-50 border-2 border-slate-100 rounded-xl font-bold outline-none focus:border-blue-500"/>
            <button onClick={()=>{if(blockedDateInput&&!localConfig.blockedDates?.includes(blockedDateInput)){save({...localConfig,blockedDates:[...(localConfig.blockedDates||[]),blockedDateInput].sort()});setBlockedDateInput("");showToast("休業日を追加しました");}}} className="bg-red-600 text-white px-4 rounded-xl font-black">追加</button>
          </div>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {(localConfig.blockedDates||[]).map(date=>{const d=new Date(date+"T00:00:00");return(
              <div key={date} className="flex justify-between items-center bg-slate-50 p-3 rounded-xl border border-slate-100">
                <span className="font-bold text-sm">{date} ({WEEKDAYS[d.getDay()]})</span>
                <button onClick={()=>{save({...localConfig,blockedDates:localConfig.blockedDates.filter(x=>x!==date)});showToast("削除しました","info");}} className="text-slate-300 hover:text-red-500"><Trash2 size={16}/></button>
              </div>
            );})}
          </div>
        </div>
      )}

      {activeSubTab==="settings"&&(
        <div className="bg-white rounded-3xl p-6 border border-slate-100 shadow-sm space-y-6">
          <div>
            <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-2">お知らせメッセージ</label>
            <textarea placeholder="ホーム画面に表示するお知らせを入力してください" value={localConfig.noticeText||""} onChange={e=>setLocalConfig({...localConfig,noticeText:e.target.value})} onBlur={()=>onSave(localConfig)} className="w-full p-4 bg-slate-50 border-2 border-slate-100 rounded-2xl font-bold focus:border-blue-500 outline-none min-h-[100px] resize-y"/>
          </div>
          <div>
            <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-2">表示名称（現場名など）</label>
            <div className="relative"><Building2 className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300" size={18}/>
              <input type="text" placeholder="例: 第一ビル現場" value={localConfig.siteName||""} onChange={e=>setLocalConfig({...localConfig,siteName:e.target.value})} onBlur={()=>onSave(localConfig)} className="w-full pl-12 pr-4 py-4 bg-slate-50 rounded-2xl font-bold outline-none focus:ring-2 ring-blue-500/20"/>
            </div>
          </div>
          <div>
            <label className="text-xs font-black text-slate-400 uppercase tracking-widest block mb-2">注文締め切り設定</label>
            <div className="flex gap-2">
              <select value={localConfig.cutoffDay||"current"} onChange={e=>save({...localConfig,cutoffDay:e.target.value})} className="p-4 bg-slate-50 rounded-2xl font-bold text-sm outline-none focus:ring-2 ring-blue-500/20">
                <option value="prev">前日</option><option value="current">当日</option>
              </select>
              <input type="time" value={localConfig.cutoffTime} onChange={e=>save({...localConfig,cutoffTime:e.target.value})} className="flex-1 p-4 bg-slate-50 rounded-2xl font-black text-lg outline-none focus:ring-2 ring-blue-500/20"/>
            </div>
            <p className="text-[10px] text-slate-400 mt-2 font-bold italic">※前日または当日の任意の時刻に設定できます</p>
          </div>
          <div className="space-y-3">
            <label className="text-xs font-black text-slate-400 uppercase tracking-widest block">曜日設定</label>
            {[{key:"allowSaturday",label:"土曜日の受付"},{key:"allowSunday",label:"日曜日の受付"},{key:"allowHolidays",label:"祝日の受付"}].map(({key,label})=>(
              <div key={key} className="p-4 bg-slate-50 rounded-2xl flex items-center justify-between">
                <span className="font-bold text-slate-600">{label}</span>
                <button onClick={()=>save({...localConfig,[key]:!localConfig[key]})} className={`w-14 h-8 rounded-full relative transition-colors duration-300 ${localConfig[key]?"bg-emerald-500":"bg-slate-300"}`}>
                  <div className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-all duration-300 ${localConfig[key]?"left-7":"left-1"}`}/>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeSubTab==="password"&&(
        <div className="bg-white rounded-3xl p-6 border border-slate-100 shadow-sm space-y-4">
          <div><h3 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-1">管理者パスワードの変更</h3><p className="text-[10px] text-slate-500 font-bold">デフォルト: 1234</p></div>
          <input type="text" placeholder="新しいパスワード" value={newPassword} onChange={e=>setNewPassword(e.target.value)} className="w-full p-4 bg-slate-50 border-2 border-slate-100 rounded-2xl font-black text-center focus:border-blue-500 outline-none"/>
          <button onClick={()=>{if(!newPassword.trim())return;if(window.confirm("パスワードを変更しますか？")){save({...localConfig,adminPasswordHash:hashPass(newPassword.trim())});setNewPassword("");showToast("パスワードを更新しました");}}} disabled={!newPassword.trim()} className="w-full py-4 bg-slate-900 text-white font-black rounded-2xl shadow-xl active:scale-95 transition-transform disabled:opacity-30">パスワードを保存</button>
        </div>
      )}
    </div>
  );
};

export default function App() {
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState("home");
  const [selectedDate, setSelectedDate] = useState(todayStr());
  const [orders, setOrders] = useState([]);
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [orderModalId, setOrderModalId] = useState(null);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);
  const [adminPass, setAdminPass] = useState("");
  const [loginError, setLoginError] = useState(false);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const { toasts, show: showToast } = useToast();

  useEffect(() => {
    signInAnonymously(auth).catch(err => console.error("Auth error:", err));
    const unsub = onAuthStateChanged(auth, setUser);
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) return;
    const configRef = doc(db, "artifacts", APP_ID, "public", "data", "settings", "config");
    const unsubConfig = onSnapshot(configRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (data.cutoffDay === undefined) data.cutoffDay = "current";
        setConfig(prev => ({ ...prev, ...data }));
      } else { setDoc(configRef, DEFAULT_CONFIG); }
    }, () => showToast("設定の取得に失敗しました", "error"));
    const ordersRef = collection(db, "artifacts", APP_ID, "public", "data", "orders");
    const unsubOrders = onSnapshot(ordersRef, (snap) => {
      setOrders(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, () => showToast("注文データの同期エラー", "error"));
    return () => { unsubConfig(); unsubOrders(); };
  }, [user]);

  const saveConfig = async (next) => {
    await setDoc(doc(db, "artifacts", APP_ID, "public", "data", "settings", "config"), next);
  };

  const handleOrderSubmit = async (userName, menuId) => {
    if (!user) return;
    const orderId = `${selectedDate}_${userName}`.replace(/\s+/g, "_");
    try {
      await setDoc(doc(db, "artifacts", APP_ID, "public", "data", "orders", orderId), { userName, menuId, date: selectedDate, userId: user.uid, updatedAt: serverTimestamp() });
      setOrderModalId(null); showToast(`${userName}さんの注文を保存しました`);
    } catch { showToast("保存に失敗しました", "error"); }
  };

  const handleCancelOrder = async (userName) => {
    try {
      await deleteDoc(doc(db, "artifacts", APP_ID, "public", "data", "orders", `${selectedDate}_${userName}`.replace(/\s+/g, "_")));
      showToast("注文をキャンセルしました", "info");
    } catch { showToast("エラーが発生しました", "error"); }
  };

  const handleAdminLogin = () => {
    if (hashPass(adminPass) === config.adminPasswordHash) { setIsAdminUnlocked(true); setLoginError(false); setAdminPass(""); }
    else { setLoginError(true); setTimeout(() => setLoginError(false), 2000); }
  };

  const isLocked = checkIsLocked(selectedDate, config);
  const isBlocked = isDayBlocked(selectedDate, config);
  const filteredOrders = useMemo(() => orders.filter(o => o.date === selectedDate), [orders, selectedDate]);
  const holName = getHolidayName(selectedDate);
  const selDayOfWeek = useMemo(() => WEEKDAYS[new Date(selectedDate + "T00:00:00").getDay()], [selectedDate]);
  const cutoffDisplay = `${config.cutoffDay === "prev" ? "前日" : "当日"} ${config.cutoffTime}`;

  if (!user) return (
    <div className="h-screen flex items-center justify-center bg-slate-50">
      <div className="text-center"><div className="text-5xl mb-4 animate-bounce">🍱</div><div className="text-slate-400 font-bold">接続中...</div></div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 flex justify-center">
      <div className="w-full max-w-md bg-white min-h-screen shadow-2xl flex flex-col relative">
        <header className="p-4 pb-2 border-b border-slate-100 flex items-center justify-between bg-white/80 backdrop-blur-md sticky top-0 z-30">
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white shadow-lg shadow-blue-600/30 shrink-0"><Utensils size={16}/></div>
            <div className="flex items-baseline gap-3 overflow-hidden">
              <h1 className="font-black text-base tracking-tight whitespace-nowrap">お弁当注文 <span className="text-blue-600 italic">Pro</span></h1>
              {config.siteName&&<div className="text-base font-black text-slate-900 truncate">{config.siteName}</div>}
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10px] font-black text-slate-400 uppercase leading-none mb-1">締め切り</div>
            <div className="text-base font-black text-red-600 leading-none tabular-nums">{cutoffDisplay}</div>
          </div>
        </header>
        <Toast toasts={toasts}/>
        <main className="flex-1 overflow-y-auto">
          {activeTab==="home"&&(
            <div className="p-4 pb-24">
              <ClockBanner config={config} targetDateStr={selectedDate} isLocked={isLocked}/>
              <div className="flex items-center gap-2 mb-6">
                <button onClick={()=>{const d=new Date(selectedDate+"T00:00:00");d.setDate(d.getDate()-1);setSelectedDate(formatDate(d));}} className="p-2 bg-slate-100 rounded-xl text-slate-500 hover:bg-slate-200 transition-colors"><ChevronLeft size={20}/></button>
                <button onClick={()=>setIsCalendarOpen(true)} className="flex-1 bg-white border border-slate-200 hover:border-blue-400 rounded-xl px-4 py-2 flex items-center justify-center gap-2 font-black text-slate-700 transition-all group overflow-hidden">
                  <CalendarDays size={16} className="text-blue-500 group-hover:scale-110 transition-transform shrink-0"/>
                  <div className="truncate flex flex-col items-center"><span className="text-sm">{selectedDate===todayStr()?"今日":selectedDate} ({selDayOfWeek})</span>{holName&&<span className="text-[8px] text-red-500 font-bold -mt-1">{holName}</span>}</div>
                  <ChevronDown size={14} className="text-slate-300 shrink-0"/>
                </button>
                <button onClick={()=>{const d=new Date(selectedDate+"T00:00:00");d.setDate(d.getDate()+1);setSelectedDate(formatDate(d));}} className="p-2 bg-slate-100 rounded-xl text-slate-500 hover:bg-slate-200 transition-colors"><ChevronRight size={20}/></button>
                {selectedDate!==todayStr()&&<button onClick={()=>setSelectedDate(todayStr())} className="p-2 bg-blue-50 text-blue-600 rounded-xl hover:bg-blue-100 transition-colors"><RotateCcw size={20}/></button>}
              </div>
              {config.noticeText&&(
                <div className="mb-6 p-4 bg-blue-50 border-2 border-blue-100 rounded-2xl flex gap-3">
                  <Megaphone size={20} className="text-blue-500 shrink-0 mt-0.5"/>
                  <div className="text-sm font-bold text-slate-700 whitespace-pre-wrap leading-relaxed">{config.noticeText}</div>
                </div>
              )}
              {!isBlocked&&isLocked&&filteredOrders.length>0&&(
                <div className="mb-6 p-6 bg-emerald-600 rounded-3xl text-white shadow-xl shadow-emerald-600/20">
                  <div className="flex items-center gap-3 mb-4"><CheckCircle size={24}/><h3 className="font-black text-lg">注文受付完了</h3></div>
                  <div className="text-sm font-bold opacity-80 mb-4">本日の集計が完了しました。製造指示をご確認ください。</div>
                  <div className="grid grid-cols-2 gap-3">
                    {config.menuItems.map(m=>{const count=filteredOrders.filter(o=>o.menuId===m.id).length;if(count===0)return null;return(<div key={m.id} className="bg-white/10 rounded-2xl p-3 border border-white/10"><div className="text-xs font-bold">{m.name}</div><div className="text-2xl font-black">{count}個</div></div>);})}
                  </div>
                </div>
              )}
              {isBlocked?(
                <div className="mt-4 p-8 bg-slate-50 border-2 border-dashed border-slate-200 rounded-3xl text-center">
                  <div className="text-4xl mb-4">🏠</div><h3 className="font-black text-slate-400">本日はお休みです</h3>
                  <p className="text-[10px] text-slate-300 font-bold uppercase tracking-widest mt-2">{holName?"祝日として設定されています":config.blockedDates?.includes(selectedDate)?"特別休業日として設定されています":"曜日設定により受付対象外です"}</p>
                </div>
              ):(
                <div>
                  <div className="flex justify-between items-center px-1 mb-2">
                    <h2 className="text-xs font-black text-slate-400 uppercase tracking-widest">Menu List</h2>
                    {!isLocked&&<div className="text-[10px] font-bold text-slate-400 italic">タップして注文を追加</div>}
                  </div>
                  {config.menuItems.map(menu=><MenuCard key={menu.id} menu={menu} orders={filteredOrders.filter(o=>o.menuId===menu.id)} onOrder={id=>setOrderModalId(id)} onCancel={handleCancelOrder} disabled={isLocked}/>)}
                </div>
              )}
              {!isBlocked&&isLocked&&filteredOrders.length===0&&(
                <div className="mt-8 text-center py-12 px-6 border-2 border-dashed border-slate-200 rounded-3xl">
                  <div className="text-4xl mb-4 opacity-50">☕</div><h3 className="font-black text-slate-400">本日の注文はありません</h3>
                  <p className="text-xs text-slate-300 mt-2 font-bold uppercase tracking-widest">No entries for this day</p>
                </div>
              )}
            </div>
          )}
          {activeTab==="admin"&&(isAdminUnlocked?(
            <AdminPanel config={config} onSave={saveConfig} orders={orders} onLock={()=>setIsAdminUnlocked(false)} showToast={showToast}/>
          ):(
            <div className="p-8 flex flex-col items-center justify-center min-h-[60vh]">
              <div className="w-20 h-20 bg-slate-900 rounded-3xl flex items-center justify-center text-white mb-6 shadow-2xl"><KeyRound size={32}/></div>
              <h2 className="text-xl font-black text-slate-900 mb-2">管理者ログイン</h2>
              <p className="text-sm text-slate-400 font-bold mb-8 text-center uppercase tracking-widest">Administrator access only</p>
              <div className="w-full max-w-xs space-y-4">
                <div className="relative">
                  <input type="password" placeholder="Password" value={adminPass} onChange={e=>setAdminPass(e.target.value)} onKeyDown={e=>e.key==="Enter"&&handleAdminLogin()}
                    className={`w-full p-4 bg-slate-50 border-2 rounded-2xl font-black text-center outline-none transition-all ${loginError?"border-red-500 animate-shake":"border-slate-100 focus:border-blue-500"}`}/>
                  {loginError&&<div className="absolute top-full left-0 w-full text-center text-[10px] text-red-500 font-bold mt-2 uppercase">Incorrect Password</div>}
                </div>
                <button onClick={handleAdminLogin} className="w-full py-4 bg-slate-900 text-white font-black rounded-2xl shadow-xl active:scale-95 transition-transform">アクセス認証</button>
                <p className="text-center text-[10px] text-slate-300 font-bold">デフォルトパスワード: 1234</p>
              </div>
            </div>
          ))}
        </main>
        <nav className="p-2 border-t border-slate-100 bg-white flex items-center justify-around">
          {[{id:"home",label:"Home",icon:<Utensils size={22}/>},{id:"admin",label:"Admin",icon:<Settings size={22}/>}].map(tab=>(
            <button key={tab.id} onClick={()=>{setActiveTab(tab.id);if(tab.id!=="admin")setIsAdminUnlocked(false);}} className={`flex flex-col items-center gap-1 py-2 px-8 rounded-2xl transition-all ${activeTab===tab.id?"bg-blue-50 text-blue-600":"text-slate-300 hover:text-slate-500"}`}>
              {tab.icon}<span className="text-[10px] font-black uppercase tracking-widest">{tab.label}</span>
            </button>
          ))}
        </nav>
        <CalendarModal isOpen={isCalendarOpen} onClose={()=>setIsCalendarOpen(false)} selectedDate={selectedDate} onSelectDate={setSelectedDate} orders={orders} config={config}/>
        {orderModalId&&<OrderModal menuItems={config.menuItems} users={config.users} selectedMenuId={orderModalId} onClose={()=>setOrderModalId(null)} onSubmit={handleOrderSubmit} ordersForDate={filteredOrders} onRegister={name=>saveConfig({...config,users:[...config.users,name].sort()})}/>}
      </div>
      <style>{`*{-ms-overflow-style:none;scrollbar-width:none;}*::-webkit-scrollbar{display:none;}@keyframes shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}.animate-shake{animation:shake 0.2s ease-in-out 0s 2;}`}</style>
    </div>
  );
}
