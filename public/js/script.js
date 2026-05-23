// ===================== GLOBAL STATE =====================
let salesChartInstance   = null;
let reportsChartInstance = null;
let catChartInstance     = null;
let activeViewBeforeSettings = 'admin';

// Shared transaction log ₱ POS saves here, dashboard reads from here
let allTransactions = [];

// ===================== VIEW ROUTING =====================
function showView(viewName) {
    ['home','login','admin','pos','settings','sitemap'].forEach(v => {
        const el = document.getElementById(v + '-view');
        if (el) el.style.display = 'none';
    });
    const target = document.getElementById(viewName + '-view');
    if (target) {
        target.style.display = (viewName === 'admin' || viewName === 'pos') ? 'flex' : 'block';
        if(viewName==='home') document.body.classList.add('home-active');
        else document.body.classList.remove('home-active');
        // Refresh POS products when switching to POS (to show updated clearance prices)
        if (viewName === 'pos') {
            renderProducts();
            updateCartUI();
            updatePOSClearanceAlert();
        }
    }
    // Remember current view across reloads
    if (viewName !== 'settings') {
        sessionStorage.setItem('posView', viewName);
    }
}

function scrollToSection(id) {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
}

// ===================== LOGIN =====================
const usernameInput = document.getElementById('username');
const passwordInput = document.getElementById('password');
const roleRadios    = document.querySelectorAll('input[name="role"]');
const loginForm     = document.getElementById('loginForm');
const submitBtn     = document.getElementById('submitBtn');
const errorMsg      = document.getElementById('errorMessage');
const successMsg    = document.getElementById('successMessage');

function autoFillCredentials() {
    const role = document.querySelector('input[name="role"]:checked')?.value;
    if (role === 'manager') {
        usernameInput.value = 'manager';
        passwordInput.value = 'manager123';
    } else {
        usernameInput.value = 'staff';
        passwordInput.value = 'staff123';
    }
    if (errorMsg)  errorMsg.style.display  = 'none';
    if (successMsg) successMsg.style.display = 'none';
}
autoFillCredentials();
roleRadios.forEach(r => r.addEventListener('change', autoFillCredentials));

loginForm.addEventListener('submit', async function(e) {
    e.preventDefault();
    const username = usernameInput.value;
    const password = passwordInput.value;
    const expectedRole = document.querySelector('input[name="role"]:checked').value;
    
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Loading...';
    
    try {
        const resp = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        const result = await resp.json();
        
        if (result.success) {
            // Verify role matches (optional but good for UX)
            if (result.user.role.toLowerCase() !== expectedRole) {
                throw new Error(`Account is a ${result.user.role}, please select the correct login tab.`);
            }
            
            if (errorMsg)   errorMsg.style.display   = 'none';
            if (successMsg) successMsg.style.display = 'block';
            
            setTimeout(() => {
                submitBtn.innerHTML = '<i class="fa-solid fa-arrow-right-to-bracket"></i> Sign In';
                if (successMsg) successMsg.style.display = 'none';
                
                if (result.user.role === 'Manager') {
                    document.getElementById('admin-user-name').innerText = result.user.name + ' (Manager)';
                    sessionStorage.setItem('posRole', 'manager');
                    sessionStorage.setItem('posUserName', result.user.name);
                    showView('admin');
                    switchAdminTab('dashboard');
                } else {
                    document.getElementById('pos-user-name').innerText = result.user.name + ' (Staff)';
                    sessionStorage.setItem('posRole', 'staff');
                    sessionStorage.setItem('posUserName', result.user.name);
                    showView('pos');
                }
            }, 800);
        } else {
            throw new Error(result.message || 'Invalid credentials');
        }
    } catch (err) {
        submitBtn.innerHTML = '<i class="fa-solid fa-arrow-right-to-bracket"></i> Sign In';
        if (successMsg) successMsg.style.display = 'none';
        if (errorMsg) {
            errorMsg.innerText = err.message;
            errorMsg.style.display = 'block';
        }
        loginForm.style.transform = 'translateX(-10px)';
        setTimeout(() => loginForm.style.transform = 'translateX(10px)',  100);
        setTimeout(() => loginForm.style.transform = 'translateX(-10px)', 200);
        setTimeout(() => loginForm.style.transform = 'translateX(0)',     300);
    }
});

function handleLogout() {
    sessionStorage.removeItem('posRole');
    sessionStorage.removeItem('posUserName');
    sessionStorage.removeItem('posView');
    sessionStorage.removeItem('posAdminTab');
    showView('login');
    autoFillCredentials();
}

// ===================== ADMIN TABS =====================
function switchAdminTab(tabName) {
    ['dashboard','inventory','transactions','reports','users','clearance'].forEach(t => {
        const el = document.getElementById(t + '-content');
        if (el) el.style.display = 'none';
    });
    const target = document.getElementById(tabName + '-content');
    if (target) target.style.display = 'block';
    document.querySelectorAll('.admin-tab').forEach(l => l.classList.remove('active'));
    const tabEl = document.getElementById('tab-' + tabName);
    if (tabEl) tabEl.classList.add('active');
    if (tabName === 'dashboard')    { refreshDashboard(); initSalesChart('week'); }
    if (tabName === 'transactions') { refreshDashboard(); renderTransactionsTable(); }
    if (tabName === 'reports')      { initReportsChart('month'); initCategoryChart(); }
    if (tabName === 'clearance')    { forceClearanceScan(); }
    // Remember current tab across reloads
    sessionStorage.setItem('posAdminTab', tabName);
}

// ===================== SETTINGS =====================
function openSettings() {
    activeViewBeforeSettings = document.getElementById('pos-view').style.display === 'flex' ? 'pos' : 'admin';
    showView('settings');
}
function closeSettings() { showView(activeViewBeforeSettings); }

// ===================== DARK MODE =====================
function toggleDarkMode(forceState) {
    const isDark = forceState !== undefined ? forceState : !document.body.classList.contains('dark-mode');
    document.body.classList.toggle('dark-mode', isDark);
    const toggle = document.getElementById('darkModeToggle');
    if (toggle) toggle.checked = isDark;
    // Persist dark mode preference
    localStorage.setItem('darkMode', isDark ? 'on' : 'off');
    const period = document.getElementById('salesPeriodSelect')?.value || 'week';
    if (salesChartInstance)   initSalesChart(period);
    if (reportsChartInstance) initReportsChart(document.getElementById('reportsPeriodSelect')?.value || 'month');
}

// Restore dark mode immediately on load (before any rendering)
(function restoreDarkMode() {
    if (localStorage.getItem('darkMode') === 'on') {
        document.body.classList.add('dark-mode');
        const toggle = document.getElementById('darkModeToggle');
        if (toggle) toggle.checked = true;
    }
})();

// ===================== DASHBOARD REFRESH =====================
function refreshDashboard() {
    const today = new Date().toDateString();
    const todaySales = allTransactions
        .filter(t => t.status !== 'Refunded' && new Date(t.ts).toDateString() === today)
        .reduce((sum, t) => sum + t.amount, 0);
    const todayCount = allTransactions
        .filter(t => t.status !== 'Refunded' && new Date(t.ts).toDateString() === today).length;

    const salesEl = document.getElementById('todaySales');
    const countEl = document.getElementById('todayTxns');
    const txnSalesEl = document.getElementById('txnTodaySales');
    const txnCountEl = document.getElementById('txnTodayCount');
    if (salesEl) salesEl.textContent = '\u20b1' + todaySales.toLocaleString('en-PH',{minimumFractionDigits:2});
    if (countEl) countEl.textContent = todayCount;
    if (txnSalesEl) txnSalesEl.textContent = '\u20b1' + todaySales.toLocaleString('en-PH',{minimumFractionDigits:2});
    if (txnCountEl) txnCountEl.textContent = todayCount;

    const tbody = document.querySelector('#dashboard-content .card:last-child tbody');
    if (tbody) {
        tbody.innerHTML = '';
        [...allTransactions].sort((a,b) => b.ts - a.ts).slice(0,5).forEach(t => {
            const status = t.status || 'Completed';
            const pill   = status === 'Refunded' ? 'status-failed' : 'status-completed';
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="font-weight:500;color:var(--primary-blue);cursor:pointer;text-decoration:underline;" onclick="showReceiptFromHistory('${t.id}')">#${t.id}</td>
                <td>${t.cashier}</td>
                <td style="color:var(--text-muted);">${formatTxTime(t.ts)}</td>
                <td style="font-weight:600;">₱${t.amount.toFixed(2)}</td>
                <td><span class="status-pill ${pill}">${status}</span></td>`;
            tbody.appendChild(tr);
        });
    }

    updateBestSellers();
}

function updateBestSellers() {
    const list = document.querySelector('#dashboard-content .product-list');
    if(!list) return;
    
    const today = new Date().toDateString();
    let productSales = {};
    allTransactions.filter(t => t.status !== 'Refunded' && new Date(t.ts).toDateString() === today).forEach(t => {
        const itemsArr = t.items.split(',');
        itemsArr.forEach(iStr => {
            const match = iStr.trim().match(/(.+?)(?: x(\d+))?$/);
            if(match) {
                const name = match[1].trim();
                const qty = parseInt(match[2] || 1);
                // Check if products array exists to get icon and correct price mapping using fuzzy match
                const p = typeof products !== 'undefined' ? products.find(prod => 
                    prod.name === name || 
                    prod.name.toLowerCase().includes(name.toLowerCase()) || 
                    name.toLowerCase().includes(prod.name.toLowerCase())
                ) : null;
                const price = p ? p.price : 0;
                const icon = p ? p.icon : 'fa-box';
                const displayName = p ? p.name : name; // Use actual full product name if found
                
                if(!productSales[displayName]) productSales[displayName] = { name: displayName, qty:0, rev:0, icon };
                productSales[displayName].qty += qty;
                productSales[displayName].rev += (qty * price);
            }
        });
    });
    
    const sorted = Object.values(productSales).sort((a,b) => b.qty - a.qty).slice(0,3);
    if(sorted.length > 0) {
        let bestSellersHtml = '';
        sorted.forEach(p => {
            bestSellersHtml += `
                <div class="product-item">
                    <div class="product-icon"><i class="fa-solid ${p.icon}"></i></div>
                    <div class="product-details"><div class="product-name">${p.name}</div><div class="product-sales">${p.qty} sold today</div></div>
                    <div class="product-revenue">₱${p.rev.toFixed(2)}</div>
                </div>
            `;
        });
        list.innerHTML = bestSellersHtml;
    } else {
        list.innerHTML = `<div style="text-align:center;color:var(--text-muted);padding:1rem;">No sales today yet.</div>`;
    }
}

function refreshReports() {
    const period = document.getElementById('reportsPeriodSelect')?.value || 'month';
    let rev = 0; let txn = 0; let catSales = {}; let prodSales = {};
    const now = new Date();
    const todayStr = now.toDateString();
    
    reportsDataSets.today.data = [0,0,0,0,0,0];
    reportsDataSets.week.data = [0,0,0,0,0,0,0];
    reportsDataSets.month.data = new Array(12).fill(0);

    allTransactions.forEach(t => {
        if (t.status === 'Refunded') return;
        const txDate = new Date(t.ts);
        const y = txDate.getFullYear(); const m = txDate.getMonth();
        const d = txDate.getDay(); const hr = txDate.getHours();
        const dateStr = txDate.toDateString();
        
        let include = false;
        
        if (period === 'today' && dateStr === todayStr) {
            include = true;
            let b = 0; if(hr<9) b=0; else if(hr<12) b=1; else if(hr<15) b=2; else if(hr<18) b=3; else if(hr<21) b=4; else b=5;
            reportsDataSets.today.data[b] += t.amount;
        } else if (period === 'week') {
            const daysAgo = Math.floor((now - txDate) / (1000*60*60*24));
            // include if within last 7 days
            if (daysAgo >= 0 && daysAgo < 7) {
                include = true;
                let dayIdx = d === 0 ? 6 : d - 1; // Mon=0 .. Sun=6
                reportsDataSets.week.data[dayIdx] += t.amount;
            }
        } else if (period === 'month' && y === now.getFullYear() && m === now.getMonth()) {
            include = true;
        } else if (period === 'lastmonth' && y === now.getFullYear() && m === (now.getMonth()-1)) {
            include = true;
        } else if (period === 'threeMonths' && y === now.getFullYear() && m >= (now.getMonth()-3)) {
            include = true;
        }

        if (y === now.getFullYear()) reportsDataSets.month.data[m] += t.amount;

        if (include) {
            rev += t.amount;
            txn++;
            if (t.items && t.items !== "Store Item(s)") {
                const itemsArr = t.items.split(',');
                itemsArr.forEach(iStr => {
                    const match = iStr.trim().match(/(.+?)(?: x(\d+))?$/);
                    if(match) {
                        const name = match[1].trim(); const qty = parseInt(match[2] || 1);
                        const p = typeof products !== 'undefined' ? products.find(prod => 
                            prod.name === name || prod.name.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(prod.name.toLowerCase())
                        ) : null;
                        const price = p ? p.price : 0; const cat = p ? p.cat : 'Other';
                        const displayName = p ? p.name : name; 
                        
                        if(!prodSales[displayName]) prodSales[displayName] = { name: displayName, cat: cat, qty:0, rev:0 };
                        prodSales[displayName].qty += qty;
                        prodSales[displayName].rev += (qty * price);
                        if(!catSales[cat]) catSales[cat] = 0;
                        catSales[cat] += (qty * price);
                    }
                });
            } else if (t.items === "Store Item(s)") {
                if(!catSales['Misc']) catSales['Misc'] = 0; catSales['Misc'] += t.amount;
            }
        }
    });

    const revKPI = document.getElementById('report-revenue');
    const txKPI = document.getElementById('report-txn');
    const avgKPI = document.getElementById('report-avg');
    const catKPI = document.getElementById('report-top-cat');

    if(revKPI) revKPI.textContent = '₱' + rev.toLocaleString('en-PH', {minimumFractionDigits:0});
    if(txKPI) txKPI.textContent = txn.toLocaleString('en-PH');
    if(avgKPI) avgKPI.textContent = '₱' + (txn > 0 ? (rev/txn) : 0).toLocaleString('en-PH', {minimumFractionDigits:2});
    
    let topCat = 'None'; let maxCatVal = -1;
    for(let c in catSales) { if(catSales[c] > maxCatVal) { maxCatVal = catSales[c]; topCat = c; } }
    if(catKPI) catKPI.innerHTML = topCat.replace(' ', '<br>');

    initReportsChart(period);

    if(catChartInstance) {
        const catKeys = Object.keys(catSales);
        const palette = ['#0082E6','#10B981','#8B5CF6','#F59E0B', '#EF4444', '#14B8A6', '#F97316', '#6366F1'];
        catChartInstance.data.labels = catKeys.length === 0 ? ['No Data'] : catKeys;
        catChartInstance.data.datasets[0].data = catKeys.length === 0 ? [1] : Object.values(catSales);
        catChartInstance.data.datasets[0].backgroundColor = catKeys.length === 0 ? ['#E2E8F0'] : catKeys.map((_, i) => palette[i % palette.length]);
        catChartInstance.update();
    }
    
    const tbody = document.getElementById('reportsBody');
    if(tbody) {
        tbody.innerHTML = '';
        Object.values(prodSales).sort((a,b) => b.rev - a.rev).forEach(p => {
             let perf = 'Good'; let pill = 'status-completed'; let rc = '';
             if (period === 'today' || period === 'week') {
                 if (p.qty >= 3) { perf = 'Top Seller'; pill = 'status-instock'; rc = 'color:var(--success-green);'; }
                 else { perf = 'Average'; pill = 'status-pending'; rc = 'color:var(--text-muted);'; }
             } else {
                 if (p.qty >= 10) { perf = 'Top Seller'; pill = 'status-instock'; rc = 'color:var(--success-green);'; }
                 else if (p.qty <= 2) { perf = 'Slow Mover'; pill = 'status-lowstock'; rc = 'color:var(--danger-red);'; }
             }
             const tr = document.createElement('tr');
             tr.innerHTML = `<td style="font-weight:500;">${p.name}</td><td style="color:var(--text-muted);">${p.cat}</td><td>${p.qty}</td><td style="font-weight:600;${rc}">₱${p.rev.toLocaleString('en-PH', {minimumFractionDigits:0})}</td><td><span class="status-pill ${pill}">${perf}</span></td>`;
             tbody.appendChild(tr);
        });
        if (Object.keys(prodSales).length === 0) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:2rem;">No product data for ${period}.</td></tr>`;
        }
    }
}

function updateDashboardAndInventoryOnSale(saleCart, totalAmount) {
    // 1. Inventory Update (in memory)
    saleCart.forEach(item => {
        const p = products.find(x => x.id === item.id);
        if (p) {
            p.stock -= item.qty;
            if (p.stock < 0) p.stock = 0;
        }
    });

    // Re-render inventory
    if (typeof renderInventoryTable === 'function') renderInventoryTable();
    if (typeof renderProducts === 'function') renderProducts();

    // Refresh KPI counts and dynamic notifications on Inventory
    let lowCount = 0, outCount = 0;
    const dynamicNotifs = document.getElementById('dynamic-notifications');
    let notifsHtml = '';

    products.forEach(p => {
        let status = 'In Stock';
        if (p.stock <= 0) status = 'Out of Stock';
        else if (p.stock < 15) status = 'Low Stock';

        if(status === 'Low Stock' || status === 'Out of Stock') {
            if(status === 'Low Stock') lowCount++;
            if(status === 'Out of Stock') outCount++;
            
            const icon = status === 'Low Stock' ? '<i class="fa-solid fa-triangle-exclamation" style="color:#F59E0B;"></i>' : '<i class="fa-solid fa-circle-xmark" style="color:#EF4444;"></i>';
            const subtitle = status === 'Low Stock' ? `Only ${p.stock} units left` : 'Restock needed';
            
            notifsHtml += `
                <div class="notif-item unread" onclick="switchAdminTab('inventory');document.getElementById('invStatusFilter').value='${status}';filterInventory();toggleNotifications();">
                    ${icon}
                    <div><strong>${status}: ${p.name}</strong><br><span>${subtitle}</span></div>
                </div>
            `;
        }
    });
    
    if (dynamicNotifs) dynamicNotifs.innerHTML = notifsHtml;

    const kpiLow = document.getElementById('inv-low-stock');
    const kpiOut = document.getElementById('inv-out-of-stock');
    if(kpiLow) kpiLow.textContent = lowCount;
    if(kpiOut) kpiOut.textContent = outCount;
    const dashAlert = document.getElementById('lowStockCount');
    if(dashAlert) dashAlert.textContent = (lowCount + outCount);

    // Refresh KPIs and counts  
    // Daily/Weekly charts would ideally use dynamic dates, falling back to dummy values for past week
    refreshDashboard();
    refreshReports();
    renderTransactionsTable();
}

function formatTxTime(ts) {
    const now  = new Date();
    const date = new Date(ts);
    const time = date.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
    return date.toDateString() === now.toDateString() ? 'Today, ' + time : date.toLocaleDateString() + ', ' + time;
}

// ===================== CHARTS =====================
const salesDataSets = {
    week:  { labels:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'], data:[1200,980,1450,1100,1800,2400,2845] },
    month: { labels:['Week 1','Week 2','Week 3','Week 4'],       data:[8400,9200,11500,14250] }
};

function changeSalesPeriod(val) { initSalesChart(val); }

function initSalesChart(period) {
    if (salesChartInstance) salesChartInstance.destroy();
    const ctx = document.getElementById('salesChart');
    if (!ctx) return;
    const ds = JSON.parse(JSON.stringify(salesDataSets[period] || salesDataSets.week));
    // Inject real POS sales for today into last data point for week view
    if (period === 'week') {
        const today = new Date().toDateString();
        const todayReal = allTransactions
            .filter(t => t.status !== 'Refunded' && new Date(t.ts).toDateString() === today)
            .reduce((s,t) => s + t.amount, 0);
        ds.data[ds.data.length-1] = Math.max(todayReal, ds.data[ds.data.length-1]);
    }
    const gridColor = document.body.classList.contains('dark-mode') ? 'rgba(148,163,184,0.1)' : '#F1F5F9';
    let grad = ctx.getContext('2d').createLinearGradient(0,0,0,300);
    grad.addColorStop(0,'rgba(0,130,230,0.4)');
    grad.addColorStop(1,'rgba(0,130,230,0.0)');
    salesChartInstance = new Chart(ctx, {
        type: 'line',
        data: { labels: ds.labels, datasets: [{
            label:'Sales (₱)', data: ds.data,
            borderColor:'#0082E6', backgroundColor:grad, borderWidth:3,
            pointBackgroundColor:'#fff', pointBorderColor:'#0082E6',
            pointBorderWidth:2, pointRadius:5, pointHoverRadius:7,
            fill:true, tension:0.4
        }]},
        options: {
            responsive:true, maintainAspectRatio:false,
            plugins:{ legend:{display:false},
                tooltip:{ backgroundColor:'#0F172A', padding:12,
                    callbacks:{ label: c => '₱' + c.parsed.y.toLocaleString() } } },
            scales:{
                y:{ beginAtZero:true, border:{display:false}, grid:{color:gridColor},
                    ticks:{ callback: v => '₱'+v.toLocaleString() } },
                x:{ border:{display:false}, grid:{display:false} }
            }
        }
    });
}

const reportsDataSets = {
    today:       { labels:['6AM-9AM','9AM-12PM','12PM-3PM','3PM-6PM','6PM-9PM','9PM-12AM'], data:[0,0,0,0,0,0] },
    week:        { labels:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'], data:[0,0,0,0,0,0,0] },
    month:       { labels:['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'], data:[32000,28500,41000,38000,45000,52000,49000,54000,46000,48250,0,0] },
    lastmonth:   { labels:['Week 1','Week 2','Week 3','Week 4'], data:[9800,10200,11000,9800] },
    threeMonths: { labels:['Last Month','2 Months Ago','3 Months Ago'],       data:[54000,46000,48250] }
};

function changeReportsPeriod(val) { refreshReports(); }

function initReportsChart(period) {
    if (reportsChartInstance) reportsChartInstance.destroy();
    const ctx = document.getElementById('reportsChart');
    if (!ctx) return;
    const ds = reportsDataSets[period] || reportsDataSets.month;
    const gridColor = document.body.classList.contains('dark-mode') ? 'rgba(148,163,184,0.1)' : '#F1F5F9';
    reportsChartInstance = new Chart(ctx, {
        type:'bar',
        data:{ labels:ds.labels, datasets:[{ label:'Revenue (₱)', data:ds.data, backgroundColor:'rgba(0,130,230,0.8)', borderRadius:6 }]},
        options:{
            responsive:true, maintainAspectRatio:false,
            plugins:{ legend:{display:false}, tooltip:{ callbacks:{ label: c => '₱'+c.parsed.y.toLocaleString() } } },
            scales:{
                y:{ beginAtZero:true, border:{display:false}, grid:{color:gridColor}, ticks:{ callback: v => '₱'+v.toLocaleString() } },
                x:{ border:{display:false}, grid:{display:false} }
            }
        }
    });
}

function initCategoryChart() {
    if (catChartInstance) catChartInstance.destroy();
    const ctx = document.getElementById('categoryChart');
    if (!ctx) return;
    catChartInstance = new Chart(ctx, {
        type:'doughnut',
        data:{ labels:['School Supplies','Bags','Perfumes','Hardware'],
            datasets:[{ data:[45,25,22,8], backgroundColor:['#0082E6','#10B981','#8B5CF6','#F59E0B'], borderWidth:0 }] },
        options:{ responsive:true, maintainAspectRatio:false,
            plugins:{ legend:{ position:'bottom', labels:{ padding:12, font:{size:12} } } } }
    });
}

// ===================== NOTIFICATIONS =====================
function toggleNotifications() {
    const panel = document.getElementById('notifPanel');
    if (panel) panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
}
function clearNotifications() {
    const panel = document.getElementById('notifPanel');
    if (panel) { panel.querySelectorAll('.notif-item').forEach(i => i.classList.remove('unread')); panel.style.display = 'none'; }
    const badge = document.querySelector('.notification-badge');
    if (badge) badge.style.display = 'none';
    showToast('All notifications cleared');
}

// ===================== DASHBOARD SEARCH =====================
const searchIndex = [
    { label:'Dashboard',          action:() => switchAdminTab('dashboard') },
    { label:'Inventory',          action:() => switchAdminTab('inventory') },
    { label:'Transactions',       action:() => switchAdminTab('transactions') },
    { label:'Sales Reports',      action:() => switchAdminTab('reports') },
    { label:'User Management',    action:() => switchAdminTab('users') },
    { label:'Low Stock Items',    action:() => { switchAdminTab('inventory'); document.getElementById('invStatusFilter').value='Low Stock'; filterInventory(); } },
    { label:'Out of Stock Items', action:() => { switchAdminTab('inventory'); document.getElementById('invStatusFilter').value='Out of Stock'; filterInventory(); } },
    { label:'Add Product',        action:() => { switchAdminTab('inventory'); openAddProductModal(); } },
    { label:'Add User',           action:() => { switchAdminTab('users'); openAddUserModal(); } },
    { label:'Settings',           action:() => openSettings() },
    { label:'Site Map',           action:() => showView('sitemap') },
];

function handleDashSearch(q) {
    const dd = document.getElementById('searchDropdown');
    if (!dd) return;
    if (!q.trim()) { dd.style.display='none'; return; }
    const results = searchIndex.filter(i => i.label.toLowerCase().includes(q.toLowerCase()));
    if (!results.length) { dd.style.display='none'; return; }
    dd.innerHTML = results.map(r =>
        `<div class="search-result-item" onclick="(${r.action.toString()})();document.getElementById('searchDropdown').style.display='none';document.getElementById('dashSearch').value='';">
            <i class="fa-solid fa-magnifying-glass" style="color:var(--text-muted);font-size:0.8rem;margin-right:6px;"></i>${r.label}
        </div>`
    ).join('');
    dd.style.display = 'block';
}

document.addEventListener('click', function(e) {
    const panel = document.getElementById('notifPanel');
    const btn   = document.getElementById('notifBtn');
    if (panel && btn && !panel.contains(e.target) && !btn.contains(e.target)) panel.style.display = 'none';
    const dd = document.getElementById('searchDropdown');
    if (dd && !dd.contains(e.target)) dd.style.display = 'none';
});

// ===================== INVENTORY FILTER =====================
function filterInventory() {
    const search = (document.getElementById('invSearch')?.value || '').toLowerCase();
    const cat    = document.getElementById('invCatFilter')?.value  || '';
    const status = document.getElementById('invStatusFilter')?.value || '';
    document.querySelectorAll('#inventoryBody tr').forEach(row => {
        const name  = row.querySelector('.product-name')?.textContent.toLowerCase() || '';
        const rCat  = row.dataset.cat    || '';
        const rStat = row.dataset.status || '';
        row.style.display = ((!search||name.includes(search)) && (!cat||rCat===cat) && (!status||rStat===status)) ? '' : 'none';
    });
}

// ===================== IMAGE UPLOAD & PREVIEW HELPERS =====================
function previewSelectedImage(input, previewId) {
    const previewContainer = document.getElementById(previewId);
    if (!previewContainer) return;
    
    const file = input.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = function(e) {
            previewContainer.innerHTML = `<img src="${e.target.result}" style="max-width:100%; max-height:120px; border-radius:6px; object-fit:contain;">`;
            // Keep base64 string on the input element for submission
            input._base64 = e.target.result;
            input._fileName = file.name;
        };
        reader.readAsDataURL(file);
    } else {
        // Reset preview
        const isEdit = previewId.includes('edit');
        previewContainer.innerHTML = `
            <i class="fa-solid fa-cloud-arrow-up"></i>
            <span>${isEdit ? 'Click to change product image file' : 'Click to select product image file'}</span>
        `;
        input._base64 = null;
        input._fileName = null;
    }
}

async function uploadImage(fileInput) {
    if (!fileInput || !fileInput._base64 || !fileInput._fileName) {
        return null; // No new image file selected
    }
    
    try {
        const response = await fetch('/api/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: fileInput._fileName,
                data: fileInput._base64
            })
        });
        
        const result = await response.json();
        if (result.success) {
            return result.path; // e.g. "images/products/12345_file.png"
        } else {
            console.error('Upload failed:', result.message);
            showToast('Failed to upload image: ' + result.message);
            return null;
        }
    } catch (err) {
        console.error('Error uploading image:', err);
        showToast('Error uploading image file');
        return null;
    }
}

// ===================== INVENTORY EDIT MODAL =====================
function openEditModal(btn) {
    const row   = btn.closest('tr');
    const dbId  = parseInt(row.dataset.id);
    const p = typeof products !== 'undefined' ? products.find(x => x.id === dbId) : null;
    if (!p) return;
    
    document.getElementById('editProdName').value  = p.name;
    document.getElementById('editProdCat').value   = p.cat;
    document.getElementById('editProdPrice').value = p.price;
    document.getElementById('editProdStock').value = p.stock;
    
    const skuInput = document.getElementById('editProdSku');
    if (skuInput) skuInput.value = p.sku || '';
    
    const imgUrl = p.image || '';
    
    // Reset file input
    const fileInput = document.getElementById('editProdImageFile');
    if (fileInput) {
        fileInput.value = '';
        fileInput._base64 = null;
        fileInput._fileName = null;
    }
    
    // Set preview
    const previewContainer = document.getElementById('editProdImagePreview');
    if (previewContainer) {
        if (imgUrl) {
            previewContainer.innerHTML = `<img src="${imgUrl}" style="max-width:100%; max-height:120px; border-radius:6px; object-fit:contain;">`;
        } else {
            previewContainer.innerHTML = `
                <i class="fa-solid fa-cloud-arrow-up"></i>
                <span>Click to change product image file</span>
            `;
        }
    }
    
    document.getElementById('editProductModal').style.display = 'flex';
    document.getElementById('editProductModal')._targetId = dbId;
}
function closeEditModal() { document.getElementById('editProductModal').style.display = 'none'; }

document.getElementById('editProductForm')?.addEventListener('submit', async function(e) {
    e.preventDefault();
    const dbId = document.getElementById('editProductModal')._targetId;
    const name  = document.getElementById('editProdName').value;
    const cat   = document.getElementById('editProdCat').value;
    const price = parseFloat(document.getElementById('editProdPrice').value);
    const stock = parseInt(document.getElementById('editProdStock').value);
    const skuInput = document.getElementById('editProdSku');
    const sku = skuInput ? skuInput.value : '';
    
    // Check if user uploaded a new image
    const fileInput = document.getElementById('editProdImageFile');
    let image = null; 
    
    const p = typeof products !== 'undefined' ? products.find(x => x.id === dbId) : null;
    if (p) image = p.image;
    
    if (fileInput && fileInput._base64) {
        showToast('Uploading product image...');
        const uploadedPath = await uploadImage(fileInput);
        if (uploadedPath) {
            image = uploadedPath;
        }
    }
    
    try {
        const resp = await fetch('/api/products/' + dbId, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, category: cat, price, stock, sku, image, icon: p ? p.icon : 'fa-box' })
        });
        const result = await resp.json();
        if (!result.success) {
            showToast('Error: ' + (result.message || 'Failed to update product'), 'error');
            return;
        }
    } catch (err) {
        showToast('Error: Could not reach server to update product', 'error');
        return;
    }
    
    // Sync with the products array
    if (p) {
        p.name = name;
        p.cat = cat;
        p.price = price;
        p.stock = stock;
        p.sku = sku;
        p.image = image || null;
    }
    
    if (typeof renderInventoryTable === 'function') renderInventoryTable();
    if (typeof renderProducts === 'function') renderProducts();
    
    closeEditModal();
    showToast('Product updated!');
});

// ===================== TRANSACTIONS TABLE =====================
function renderTransactionsTable() {
    const tbody = document.getElementById('transactionsBody');
    if (!tbody) return;
    tbody.innerHTML = '';
    [...allTransactions].sort((a,b) => b.ts - a.ts).forEach(t => {
        const status = t.status || 'Completed';
        const pill   = status === 'Refunded' ? 'status-failed' : 'status-completed';
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="font-weight:500;color:var(--primary-blue);cursor:pointer;text-decoration:underline;" onclick="showReceiptFromHistory('${t.id}')">#${t.id}</td>
            <td>${t.cashier}</td>
            <td style="color:var(--text-muted);">${formatTxTime(t.ts)}</td>
            <td style="color:var(--text-muted);">${t.items}</td>
            <td style="font-weight:600;">₱${t.amount.toFixed(2)}</td>
            <td><span class="status-pill ${pill}">${status}</span></td>`;
        tbody.appendChild(tr);
    });
}

function showReceiptFromHistory(txnId) {
    const t = allTransactions.find(x => x.id === txnId);
    if(!t) return;
    
    // Parse cart data if mock transaction
    let receiptCart = t.cart;
    if(!receiptCart) {
        receiptCart = [];
        const itemsArr = t.items.split(',');
        itemsArr.forEach(iStr => {
            const match = iStr.trim().match(/(.+?)(?: x(\d+))?$/);
            if(match) {
                const name = match[1].trim();
                const qty = parseInt(match[2] || 1);
                const p = typeof products !== 'undefined' ? products.find(prod => 
                    prod.name === name || prod.name.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(prod.name.toLowerCase())
                ) : null;
                const price = p ? p.price : 0;
                receiptCart.push({ name: p ? p.name : name, qty: qty, price: price });
            }
        });
    }

    const dateObj = new Date(t.ts);
    document.getElementById('receipt-date').innerText = dateObj.toLocaleDateString();
    document.getElementById('receipt-time').innerText = dateObj.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
    document.getElementById('receipt-id').innerText = t.id;
    document.getElementById('receipt-cashier').innerText = t.cashier;

    const tbody = document.getElementById('receipt-items-body');
    tbody.innerHTML = '';
    let calcSub = 0;
    receiptCart.forEach(item => {
        const itemTotal = item.price * item.qty;
        calcSub += itemTotal;
        const tr = document.createElement('tr');
        tr.innerHTML=`<td>${item.name}</td><td style="text-align:center;">${item.qty}</td><td style="text-align:right;">₱${itemTotal.toFixed(2)}</td>`;
        tbody.appendChild(tr);
    });

    const total = t.amount || calcSub;

    document.getElementById('receipt-subtotal').innerText = t.sub !== undefined ? `₱${t.sub.toFixed(2)}` : `₱${calcSub.toFixed(2)}`;
    document.getElementById('receipt-total').innerText = `₱${total.toFixed(2)}`;
    document.getElementById('receipt-cash').innerText = t.cash !== undefined ? `₱${t.cash.toFixed(2)}` : `₱${total.toFixed(2)}`;
    document.getElementById('receipt-change').innerText = t.change !== undefined ? `₱${t.change.toFixed(2)}` : `₱0.00`;

    const btn = document.querySelector('#receipt-modal .btn-outline');
    const oldHtml = btn.innerHTML;
    const oldOnclick = btn.getAttribute('onclick');
    btn.innerHTML = '<i class="fa-solid fa-arrow-left"></i> Close';
    btn.onclick = function() {
        document.getElementById('receipt-modal').style.display = 'none';
        btn.innerHTML = oldHtml;
        btn.setAttribute('onclick', oldOnclick);
    };

    document.getElementById('receipt-modal').style.display = 'flex';
}

// ===================== EXPORT CSV =====================
// ==================== EXPORT MODAL FUNCTIONS ====================
let selectedExportRange = 'today';
let exportType = 'transactions'; // 'transactions' or 'reports'

function showExportModal(type = 'transactions') {
exportType = type;
const modal = document.getElementById('exportModal');
const title = document.getElementById('exportTitle');
const btnText = document.getElementById('exportBtnText');

if (type === 'reports') {
title.textContent = 'Export Sales Report';
btnText.textContent = 'Export Report';
} else {
title.textContent = 'Export Transactions';
btnText.textContent = 'Export CSV';
}

modal.style.display = 'flex';
toggleExportDateInputs();
}

function closeExportModal() {
document.getElementById('exportModal').style.display = 'none';
}

function toggleExportDateInputs() {
const range = document.getElementById('exportRangeSelect').value;
const customInputs = document.getElementById('customDateInputs');
customInputs.style.display = range === 'custom' ? 'flex' : 'none';
}

function getDateRange(rangeType) {
const now = new Date();
const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
const result = { start: null, end: null };

switch(rangeType) {
case 'today':
result.start = today;
result.end = new Date(today.getTime() + 86400000);
break;
case 'yesterday':
result.start = new Date(today.getTime() - 86400000);
result.end = today;
break;
case 'week':
const dayOfWeek = today.getDay() || 7;
result.start = new Date(today.getTime() - (dayOfWeek - 1) * 86400000);
result.end = new Date(result.start.getTime() + 7 * 86400000);
break;
case 'lastweek':
const prevWeekOffset = ((today.getDay() || 7) + 7) * 86400000;
result.start = new Date(today.getTime() - prevWeekOffset);
result.end = new Date(result.start.getTime() + 7 * 86400000);
break;
case 'month':
result.start = new Date(today.getFullYear(), today.getMonth(), 1);
result.end = new Date(today.getFullYear(), today.getMonth() + 1, 1);
break;
case 'lastmonth':
result.start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
result.end = new Date(today.getFullYear(), today.getMonth(), 1);
break;
case 'custom':
const fromVal = document.getElementById('exportFromDate').value;
const toVal = document.getElementById('exportToDate').value;
if (fromVal && toVal) {
result.start = new Date(fromVal);
result.end = new Date(new Date(toVal).getTime() + 86400000);
} else {
result.start = today;
result.end = new Date(today.getTime() + 86400000);
}
break;
default:
result.start = today;
result.end = new Date(today.getTime() + 86400000);
}
return result;
}

function confirmExport() {
const rangeType = document.getElementById('exportRangeSelect').value;
const dateRange = getDateRange(rangeType);

if (exportType === 'reports') {
exportReportCSV(dateRange.start, dateRange.end, rangeType);
} else {
exportTransactionsCSV(dateRange.start, dateRange.end, rangeType);
}
}

function exportTransactionsCSV(startDate, endDate, rangeLabel) {
const rows = [['Order ID','Cashier','Date/Time','Items','Amount','Status']];
const filtered = allTransactions.filter(t => {
const txDate = new Date(t.ts);
return txDate >= startDate && txDate < endDate;
});

filtered.forEach(t => rows.push(['#'+t.id, t.cashier, formatTxTime(t.ts), '"'+t.items+'"', '₱'+t.amount.toFixed(2), t.status||'Completed']));

const csv = rows.map(r => r.join(',')).join('\n');
const blob = new Blob(['\uFEFF' + csv], {type:'text/csv;charset=utf-8;'});
const url = URL.createObjectURL(blob);
const rangeStr = rangeLabel ? `_${rangeLabel}` : '';
const filename = `PayDaily_Transactions${rangeStr}_${new Date().toISOString().slice(0,10)}.csv`;
const a = Object.assign(document.createElement('a'), { href:url, download: filename });
a.click();
URL.revokeObjectURL(url);
showToast(`Exported ${filtered.length} transaction(s)!`);
}

function exportReportCSV(startDate, endDate, rangeLabel) {
const tbody = document.querySelector('#reports-content tbody');
if(!tbody) return;

const filtered = allTransactions.filter(t => {
const txDate = new Date(t.ts);
return txDate >= startDate && txDate < endDate;
});

// Calculate product sales for the selected period
let productSales = {};
filtered.forEach(t => {
const itemsArr = t.items.split(',');
itemsArr.forEach(itemStr => {
const match = itemStr.trim().match(/(.+?)(?: x(\d+))?$/);
if (match) {
const name = match[1].trim();
const qty = parseInt(match[2] || 1);
if (!productSales[name]) productSales[name] = { qty: 0, revenue: 0 };
productSales[name].qty += qty;
const product = products.find(p => p.name === name);
if (product) productSales[name].revenue += qty * product.price;
}
});
});

const rows = [['Product', 'Category', 'Units Sold', 'Revenue', 'Performance']];
Object.keys(productSales).forEach(name => {
const product = products.find(p => p.name === name);
const data = productSales[name];
const performance = data.qty >= 10 ? 'High' : data.qty >= 5 ? 'Medium' : 'Low';
rows.push([
`"${name}"`,
`"${product ? product.cat : 'N/A'}"`,
data.qty.toString(),
`₱${data.revenue.toFixed(2)}`,
performance
]);
});

const csv = rows.map(r => r.join(',')).join('\n');
const blob = new Blob(['\uFEFF' + csv], {type:'text/csv;charset=utf-8;'});
const url = URL.createObjectURL(blob);
const rangeStr = rangeLabel ? `_${rangeLabel}` : '';
const filename = `PayDaily_SalesReport${rangeStr}_${new Date().toISOString().slice(0,10)}.csv`;
const a = Object.assign(document.createElement('a'), { href:url, download: filename });
a.click();
URL.revokeObjectURL(url);
showToast(`Exported report with ${Object.keys(productSales).length} product(s)!`);
}

function closeExportModal() {
document.getElementById('exportModal').style.display = 'none';
}

function toggleExportDateInputs() {
const range = document.getElementById('exportRangeSelect').value;
const customInputs = document.getElementById('customDateInputs');
customInputs.style.display = range === 'custom' ? 'flex' : 'none';
}

function getDateRange(rangeType) {
const now = new Date();
const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
const result = { start: null, end: null };

switch(rangeType) {
case 'today':
result.start = today;
result.end = new Date(today.getTime() + 86400000);
break;
case 'yesterday':
result.start = new Date(today.getTime() - 86400000);
result.end = today;
break;
case 'week':
const dayOfWeek = today.getDay() || 7;
result.start = new Date(today.getTime() - (dayOfWeek - 1) * 86400000);
result.end = new Date(result.start.getTime() + 7 * 86400000);
break;
case 'lastweek':
const prevWeekOffset = ((today.getDay() || 7) + 7) * 86400000;
result.start = new Date(today.getTime() - prevWeekOffset);
result.end = new Date(result.start.getTime() + 7 * 86400000);
break;
case 'month':
result.start = new Date(today.getFullYear(), today.getMonth(), 1);
result.end = new Date(today.getFullYear(), today.getMonth() + 1, 1);
break;
case 'lastmonth':
result.start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
result.end = new Date(today.getFullYear(), today.getMonth(), 1);
break;
case 'custom':
const fromVal = document.getElementById('exportFromDate').value;
const toVal = document.getElementById('exportToDate').value;
if (fromVal && toVal) {
result.start = new Date(fromVal);
result.end = new Date(new Date(toVal).getTime() + 86400000);
} else {
result.start = today;
result.end = new Date(today.getTime() + 86400000);
}
break;
default:
result.start = today;
result.end = new Date(today.getTime() + 86400000);
}
return result;
}

function confirmExport() {
const rangeType = document.getElementById('exportRangeSelect').value;
const dateRange = getDateRange(rangeType);
exportTransactionsCSV(dateRange.start, dateRange.end, rangeType);
closeExportModal();
}

function exportTransactionsCSV(startDate, endDate, rangeLabel) {
const rows = [['Order ID','Cashier','Date/Time','Items','Amount','Status']];
const filtered = allTransactions.filter(t => {
const txDate = new Date(t.ts);
return txDate >= startDate && txDate < endDate;
});

filtered.forEach(t => rows.push(['#'+t.id, t.cashier, formatTxTime(t.ts), '"'+t.items+'"', '₱'+t.amount.toFixed(2), t.status||'Completed']));

const csv = rows.map(r => r.join(',')).join('\n');
const blob = new Blob(['\uFEFF' + csv], {type:'text/csv;charset=utf-8;'});
const url = URL.createObjectURL(blob);
const rangeStr = rangeLabel ? `_${rangeLabel}` : '';
const filename = `PayDaily_Transactions${rangeStr}_${new Date().toISOString().slice(0,10)}.csv`;
const a = Object.assign(document.createElement('a'), { href:url, download: filename });
a.click();
URL.revokeObjectURL(url);
showToast(`Exported ${filtered.length} transaction(s)!`);
}

// ===================== POS PRODUCTS =====================
let products = [];

// Fetch products from the database and sync everything
async function fetchProducts() {
    try {
        const resp = await fetch('/api/products');
        const result = await resp.json();
        if (result.success) {
            products = result.data.map(p => ({
                id: p.id,
                name: p.name,
                cat: p.category,
                price: p.price,
                icon: p.icon || 'fa-box',
                stock: p.stock !== undefined ? p.stock : 0,
                sku: p.sku || '',
                image: p.image || null,
                clearance: p.clearance || false,
                originalPrice: p.originalPrice || p.price
            }));
        }
    } catch (e) {
        console.error('Failed to fetch products:', e);
        // Fallback: leave products as-is (empty or previously loaded)
    }

    renderInventoryTable();
    renderProducts();
}

function renderInventoryTable() {
    const tbody = document.getElementById('inventoryBody');
    if (!tbody) return;
    tbody.innerHTML = '';
    
    products.forEach(p => {
        let pC='high',w=80,sP='status-instock',sT='In Stock';
        if(p.stock<=0){pC='low';w=0;sP='status-outstock';sT='Out of Stock';}
        else if(p.stock<15){pC='medium';w=30;sP='status-lowstock';sT='Low Stock';}
        
        const tr = document.createElement('tr');
        tr.dataset.cat = p.cat;
        tr.dataset.status = sT;
        tr.dataset.image = p.image || '';
        tr.dataset.id = p.id;
        
        const iconContent = p.image ? `<img src="${p.image}" style="width:100%;height:100%;object-fit:cover;border-radius:4px;">` : `<i class="fa-solid ${p.icon}"></i>`;
        
        tr.innerHTML=`<td><div class="product-item"><div class="product-icon" style="width:40px;height:40px;font-size:1.2rem;display:flex;align-items:center;justify-content:center;overflow:hidden;">${iconContent}</div><div><div class="product-name" style="margin:0;">${p.name}</div><div class="product-sku">${p.sku}</div></div></div></td>
            <td style="color:var(--text-muted);">${p.cat}</td><td style="font-weight:600;">₱${p.price.toFixed(2)}</td>
            <td><div class="stock-level-wrapper"><div class="stock-progress"><div class="stock-progress-bar ${pC}" style="width:${w}%;"></div></div><span class="stock-text">${p.stock} units</span></div></td>
            <td><span class="status-pill ${sP}">${sT}</span></td>
            <td><div class="table-actions" style="justify-content:flex-end;"><i class="fa-solid fa-pen action-icon" onclick="openEditModal(this)"></i><i class="fa-solid fa-trash-can action-icon delete" onclick="deleteProduct(this)"></i></div></td>`;
        
        tbody.appendChild(tr);
    });
    
    // Update inventory KPIs based on fresh data
    let lowCount = 0, outCount = 0, inventoryValue = 0;
    products.forEach(p => {
        if(p.stock <= 0) outCount++;
        else if(p.stock < 15) lowCount++;
        inventoryValue += (p.price * p.stock);
    });
    const kpiTotal = document.getElementById('inv-total');
    const kpiLow = document.getElementById('inv-low-stock');
    const kpiOut = document.getElementById('inv-out-of-stock');
    const kpiValue = document.getElementById('inv-value');
    if(kpiTotal) kpiTotal.textContent = products.length;
    if(kpiLow) kpiLow.textContent = lowCount;
    if(kpiOut) kpiOut.textContent = outCount;
    if(kpiValue) kpiValue.textContent = '₱' + inventoryValue.toLocaleString('en-PH', {minimumFractionDigits:0});
    
    // Also re-apply filter if any
    filterInventory();
}

let cart = [], currentCategory = 'All Items', searchQuery = '';

function filterProducts(catName, el) {
    currentCategory = catName;
    document.querySelectorAll('.category-pill').forEach(p => p.classList.remove('active'));
    if (el) el.classList.add('active');
    renderProducts();
}
function searchProducts(q) { searchQuery = q.toLowerCase(); renderProducts(); }

function updateDynamicCategories() {
    const uniqueCats = [...new Set(products.map(p => p.cat).filter(c => c))].sort();

    // 1. Update datalist
    const datalist = document.getElementById('cat-list');
    if (datalist) {
        datalist.innerHTML = uniqueCats.map(c => `<option value="${c}">`).join('');
    }

    // 2. Update POS category pills
    const posContainer = document.getElementById('posCategoryContainer');
    if (posContainer) {
        let html = `
            <!-- Dynamic categories will be rendered here by JavaScript -->
            <div class="category-pill ${currentCategory === 'All Items' ? 'active' : ''}" onclick="filterProducts('All Items',this)">
                <svg viewBox="0 0 16 16" width="14" height="14">
                    <rect x="2" y="2" width="5" height="5" rx="1" fill="currentColor" opacity="0.6" />
                    <rect x="9" y="2" width="5" height="5" rx="1" fill="currentColor" />
                    <rect x="2" y="9" width="5" height="5" rx="1" fill="currentColor" />
                    <rect x="9" y="9" width="5" height="5" rx="1" fill="currentColor" opacity="0.6" />
                </svg> All Items
            </div>
            <div class="category-pill clearance-pill" style="${products.some(p => p.clearance) ? '' : 'display:none;'}" onclick="filterProducts('Clearance',this)">
                <svg viewBox="0 0 16 16" width="14" height="14">
                    <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2" />
                    <text x="8" y="11" text-anchor="middle" font-size="8" font-weight="700" fill="currentColor">%</text>
                </svg> Clearance
            </div>
        `;

        uniqueCats.forEach(cat => {
            const isActive = currentCategory === cat ? 'active' : '';
            html += `
                <div class="category-pill ${isActive}" onclick="filterProducts('${cat}',this)">
                    <svg viewBox="0 0 16 16" width="14" height="14">
                        <rect x="3" y="3" width="10" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.5" />
                        <line x1="3" y1="7" x2="13" y2="7" stroke="currentColor" stroke-width="1.5" />
                    </svg> ${cat}
                </div>
            `;
        });
        posContainer.innerHTML = html;
    }
}

function renderProducts() {
    updateDynamicCategories();
    const grid = document.getElementById('productGrid');
    if (!grid) return;
    grid.innerHTML = '';
    let filtered = products;
    if (currentCategory === 'Clearance') {
        filtered = products.filter(p => p.clearance);
    } else if (currentCategory !== 'All Items') {
        filtered = filtered.filter(p => p.cat === currentCategory);
    }
    if (searchQuery) filtered = filtered.filter(p => p.name.toLowerCase().includes(searchQuery) || p.cat.toLowerCase().includes(searchQuery));
    if (!filtered.length) { grid.innerHTML=`<div class="pos-empty-state"><svg viewBox="0 0 64 64" class="empty-icon"><rect x="12" y="20" width="40" height="32" rx="4" fill="#E5F3FF" stroke="#0082E6" stroke-width="2" opacity="0.3"/><path d="M20 28 L44 28 M20 36 L36 36" stroke="#0082E6" stroke-width="2" stroke-linecap="round" opacity="0.4"/><circle cx="48" cy="16" r="10" fill="#FEF3C7" stroke="#F59E0B" stroke-width="2"/><text x="48" y="20" text-anchor="middle" font-size="12" fill="#F59E0B">?</text></svg><p>No products found</p></div>`; return; }
    // Sort: clearance items first, then by name
    filtered.sort((a, b) => {
        if (a.clearance && !b.clearance) return -1;
        if (!a.clearance && b.clearance) return 1;
        return a.name.localeCompare(b.name);
    });

    filtered.forEach(p => {
        const card = document.createElement('div');
        card.className = `pos-product-card bolder-pos-card ${p.clearance ? 'clearance-card' : ''}`;
        const iconSvg = getProductIconSvg(p.cat, p.name);
        card.innerHTML = `
            ${p.clearance ? '<div class="clearance-badge">SALE</div>' : ''}
            <div class="pos-product-image bolder-product-image ${p.clearance ? 'clearance-image' : ''}">
                ${p.image ? '<img src="' + p.image + '" alt="' + p.name + '" style="max-width:100%; max-height:100%; border-radius:8px; object-fit:contain;">' : iconSvg}
            </div>
            <div class="pos-product-name">${p.name}</div>
            <div class="pos-product-cat">${p.cat}</div>
            <div class="pos-product-footer">
                <div class="pos-product-price bolder-product-price">
                    ${p.clearance ? `<span class="clearance-original">₱${p.originalPrice.toFixed(2)}</span> <span class="clearance-price">₱${p.price.toFixed(2)}</span>` : `<span class="regular-price">₱${p.price.toFixed(2)}</span>`}
                </div>
                <button class="pos-add-btn bolder-add-btn ${p.clearance ? 'clearance-add-btn' : ''}" onclick="addToCart(${p.id})"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
            </div>`;
        grid.appendChild(card);
    });
}

function getProductIconSvg(category, name) {
    const icons = {
        'School Supplies': `<svg viewBox="0 0 64 64" class="product-icon-svg"><rect x="16" y="8" width="32" height="48" rx="3" fill="#DBEAFE" stroke="#0082E6" stroke-width="2"/><line x1="24" y1="18" x2="40" y2="18" stroke="#0082E6" stroke-width="2"/><line x1="24" y1="26" x2="36" y2="26" stroke="#0082E6" stroke-width="2" opacity="0.6"/><line x1="24" y1="34" x2="38" y2="34" stroke="#0082E6" stroke-width="2" opacity="0.4"/><circle cx="44" cy="44" r="8" fill="#0082E6"/><text x="44" y="48" text-anchor="middle" font-size="10" fill="white">₱</text></svg>`,
        'Bags': `<svg viewBox="0 0 64 64" class="product-icon-svg"><rect x="12" y="20" width="40" height="32" rx="4" fill="#FEF3C7" stroke="#F59E0B" stroke-width="2"/><path d="M20 20 V14 Q20 8 32 8 Q44 8 44 14 V20" fill="none" stroke="#F59E0B" stroke-width="2"/><rect x="24" y="28" width="16" height="4" rx="1" fill="#F59E0B" opacity="0.4"/><rect x="24" y="36" width="12" height="2" rx="1" fill="#F59E0B" opacity="0.6"/></svg>`,
        'Perfumes & Colognes': `<svg viewBox="0 0 64 64" class="product-icon-svg"><rect x="24" y="12" width="16" height="28" rx="3" fill="#F3E8FF" stroke="#9333EA" stroke-width="2"/><rect x="20" y="40" width="24" height="12" rx="2" fill="#F3E8FF" stroke="#9333EA" stroke-width="2"/><circle cx="32" cy="22" r="4" fill="#9333EA" opacity="0.3"/><path d="M40 16 L46 10 M42 24 L48 18" stroke="#9333EA" stroke-width="2" stroke-linecap="round"/></svg>`,
        'Hardware': `<svg viewBox="0 0 64 64" class="product-icon-svg"><rect x="14" y="14" width="36" height="36" rx="4" fill="#E5F3FF" stroke="#0082E6" stroke-width="2"/><circle cx="32" cy="32" r="10" fill="none" stroke="#0082E6" stroke-width="2"/><circle cx="32" cy="32" r="4" fill="#0082E6"/><rect x="30" y="8" width="4" height="8" rx="1" fill="#0082E6"/><rect x="30" y="48" width="4" height="8" rx="1" fill="#0082E6"/><rect x="8" y="30" width="8" height="4" rx="1" fill="#0082E6"/><rect x="48" y="30" width="8" height="4" rx="1" fill="#0082E6"/></svg>`,
        'Clearance': `<svg viewBox="0 0 64 64" class="product-icon-svg"><circle cx="32" cy="32" r="24" fill="#FFF1F2" stroke="#E11D48" stroke-width="2"/><text x="32" y="28" text-anchor="middle" font-size="14" font-weight="700" fill="#E11D48">%</text><path d="M20 40 L44 24" stroke="#E11D48" stroke-width="3" stroke-linecap="round"/></svg>`,
        'default': `<svg viewBox="0 0 64 64" class="product-icon-svg"><rect x="16" y="12" width="32" height="40" rx="4" fill="#F1F5F9" stroke="#64748B" stroke-width="2"/><circle cx="32" cy="28" r="8" fill="#64748B" opacity="0.3"/><path d="M24 44 L40 44" stroke="#64748B" stroke-width="2" stroke-linecap="round"/></svg>`
    };
    return icons[category] || icons['default'];
}

function addToCart(id) {
    const p = products.find(x => x.id === id);
    const ex = cart.find(x => x.id === id);
    const reqQty = (ex ? ex.qty : 0) + 1;
    
    if (reqQty > p.stock) {
        showToast(`Warning: Cannot add! Only ${p.stock} units of ${p.name} left in stock.`);
        return;
    }
    if(ex) ex.qty += 1; else cart.push({...p, qty:1});
    updateCartUI();
}

function changeQty(id, delta) {
    const p = products.find(x => x.id === id);
    const i = cart.find(x => x.id === id);
    if (i) {
        const reqQty = i.qty + delta;
        if (delta > 0 && reqQty > p.stock) {
            showToast(`Warning: Cannot add! Only ${p.stock} units of ${p.name} left in stock.`);
            return;
        }
        i.qty += delta; 
        if(i.qty <= 0) cart = cart.filter(x => x.id !== id);
    }
    updateCartUI();
}
function clearCart() { cart=[]; updateCartUI(); }
function updateCartUI() {
    const c=document.getElementById('cartContainer');
    if(!c) return;
    if(!cart.length){
        c.innerHTML=`<div class="empty-cart-msg bolder-empty-cart"><svg viewBox="0 0 80 80" class="cart-empty-icon"><rect x="20" y="30" width="40" height="32" rx="4" fill="#E5F3FF" stroke="#0082E6" stroke-width="2" opacity="0.3"/><path d="M24 30 L28 18 L52 18 L56 30" fill="none" stroke="#0082E6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.5"/><circle cx="35" cy="52" r="4" fill="#0082E6" opacity="0.4"/><circle cx="45" cy="52" r="4" fill="#0082E6" opacity="0.4"/><path d="M32 24 L36 12 L44 12 L48 24" fill="none" stroke="#0082E6" stroke-width="2" stroke-linecap="round" opacity="0.3"/></svg><span class="empty-title">Your cart is empty</span><span class="empty-hint">Tap products to add items</span></div>`;
        ['cartSubtotal','cartTotal'].forEach(id=>{const el=document.getElementById(id);if(el)el.innerText='₱0.00';});
        return;
    }
    c.innerHTML=''; let sub=0;
    cart.forEach(item=>{
        const tot=item.price*item.qty; sub+=tot;
        const p = products.find(x => x.id === item.id);
        const iconSvg = p ? getProductIconSvg(p.cat, p.name) : getProductIconSvg('default');
        const div=document.createElement('div'); div.className='cart-item bolder-cart-item';
        div.innerHTML=`
            <div class="cart-item-icon bolder-cart-icon">
                ${item.image ? '<img src="' + item.image + '" alt="' + item.name + '" style="max-width:100%; max-height:100%; border-radius:8px; object-fit:contain;">' : iconSvg}
            </div>
            <div class="cart-item-details"><div class="cart-item-name">${item.name}</div><div class="cart-item-sub">₱${item.price.toFixed(2)} ?? ${item.qty}</div></div>
            <div class="cart-item-price-col"><div class="cart-item-total">₱${tot.toFixed(2)}</div></div>
            <div class="cart-qty-controls bolder-qty-controls">
                <button class="qty-btn" onclick="changeQty(${item.id},1)"><svg viewBox="0 0 16 16" width="12" height="12"><path d="M8 4v8M4 8h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
                <button class="qty-btn" onclick="changeQty(${item.id},-1)"><svg viewBox="0 0 16 16" width="12" height="12"><path d="M4 8h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
            </div>`;
        c.appendChild(div);
    });
    const total=sub;
    document.getElementById('cartSubtotal').innerText=`₱${sub.toFixed(2)}`;
    document.getElementById('cartTotal').innerText=`₱${total.toFixed(2)}`;
}

// ===================== CASH INPUT & CHANGE CALCULATOR =====================
function calculateChange() {
    const totalEl = document.getElementById('cartTotal');
    const cashEl  = document.getElementById('cashInput');
    const changeDisplay = document.getElementById('changeDisplay');
    const changeAmount  = document.getElementById('changeAmount');
    const insufficient  = document.getElementById('insufficientFunds');
    if (!totalEl || !cashEl) return;

    const total = parseFloat(totalEl.innerText.replace('₱','').replace(',','')) || 0;
    const cash  = parseFloat(cashEl.value) || 0;

    if (cash <= 0 || total === 0) {
        changeDisplay.style.display = 'none';
        insufficient.style.display  = 'none';
        return;
    }
    if (cash < total) {
        changeDisplay.style.display = 'none';
        insufficient.style.display  = 'flex';
    } else {
        insufficient.style.display  = 'none';
        changeDisplay.style.display = 'flex';
        changeAmount.textContent    = '₱' + (cash - total).toFixed(2);
    }
}

function setQuickCash(amount) {
    const cashEl = document.getElementById('cashInput');
    if (cashEl) { cashEl.value = amount; calculateChange(); }
}

// ===================== COMPLETE SALE ₱ saves to shared dashboard =====================
async function completeSale() {
    if(!cart.length) return alert('Cart is empty.');

    const sub   = cart.reduce((s,i)=>s+i.price*i.qty,0);
    const total = sub;

    // Validate cash input
    const cashEl  = document.getElementById('cashInput');
    const cash    = parseFloat(cashEl?.value) || 0;
    if (cash <= 0)     return alert('Please enter the cash amount received from the customer.');
    if (cash < total)  return alert('Insufficient cash. Total is ₱' + total.toFixed(2));

    const change  = cash - total;
    const now     = new Date();
    const txId    = 'TXN-'+Math.floor(Math.random()*900000+100000);
    const cashier = document.getElementById('pos-user-name')?.innerText||'Staff';
    const items   = cart.map(i=>i.name+(i.qty>1?' x'+i.qty:'')).join(', ');

    // --> NEW: Prepare and send data to the backend
    const saleData = {
        orderId: txId,
        cartTotal: total,
        cashierName: cashier,
        date: now.toISOString(),
        items: items
    };

    try {
        const response = await fetch('/api/sales', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(saleData)
        });
        if (!response.ok) throw new Error('Failed to save to database');
        
        const newTransaction = { 
            id: txId, 
            cashier: cashier, 
            date: 'Today, '+now.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}), 
            items: items, 
            amount: total, 
            ts: now.getTime(),
            status: 'Completed',
            sub: sub,
            cash: cash,
            change: change
        };

        // 1. Keep saving locally for UI responsiveness to work instantly
        allTransactions.unshift({...newTransaction, cart: [...cart] });
        updateDashboardAndInventoryOnSale(cart, total);

        // 2. Fill receipt
        document.getElementById('receipt-date').innerText    = now.toLocaleDateString();
        document.getElementById('receipt-time').innerText    = now.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
        document.getElementById('receipt-id').innerText      = txId;
        document.getElementById('receipt-cashier').innerText = cashier;

        const tbody = document.getElementById('receipt-items-body');
        tbody.innerHTML = '';
        cart.forEach(item=>{
            const tr = document.createElement('tr');
            tr.innerHTML=`<td>${item.name}</td><td style="text-align:center;">${item.qty}</td><td style="text-align:right;">₱${(item.price*item.qty).toFixed(2)}</td>`;
            tbody.appendChild(tr);
        });

        document.getElementById('receipt-subtotal').innerText = `₱${sub.toFixed(2)}`;
        document.getElementById('receipt-total').innerText    = `₱${total.toFixed(2)}`;
        document.getElementById('receipt-cash').innerText     = `₱${cash.toFixed(2)}`;
        document.getElementById('receipt-change').innerText   = `₱${change.toFixed(2)}`;

        document.getElementById('receipt-modal').style.display = 'flex';
    } catch (error) {
        alert("Error saving transaction to the database.");
    }
}
function closeReceipt() {
    document.getElementById('receipt-modal').style.display='none';
    const cashEl = document.getElementById('cashInput');
    if (cashEl) cashEl.value = '';
    const changeDisplay = document.getElementById('changeDisplay');
    if (changeDisplay) changeDisplay.style.display = 'none';
    const insufficient = document.getElementById('insufficientFunds');
    if (insufficient) insufficient.style.display = 'none';
    clearCart();
}

// ===================== DELETE PRODUCT =====================
async function deleteProduct(btn) {
    const row = btn.closest('tr');
    const dbId = parseInt(row.dataset.id);
    if (!dbId) return;

    // Call the server to delete from DB
    try {
        const resp = await fetch('/api/products/' + dbId, { method: 'DELETE' });
        if (!resp.ok) {
            const err = await resp.json().catch(() => ({}));
            showToast('Error: ' + (err.message || 'Failed to delete product'), 'error');
            return;
        }
    } catch (e) {
        showToast('Error: Could not reach server', 'error');
        return;
    }

    // Remove from in-memory array
    const pIndex = products.findIndex(x => x.id === dbId);
    if (pIndex !== -1) products.splice(pIndex, 1);

    // Re-render
    if (typeof renderInventoryTable === 'function') renderInventoryTable();
    if (typeof renderProducts === 'function') renderProducts();
    showToast('Product deleted permanently.');
}

// ===================== ADD PRODUCT MODAL =====================
function openAddProductModal()  { document.getElementById('add-product-modal').style.display='flex'; }
function closeAddProductModal() {
    document.getElementById('add-product-modal').style.display='none';
    document.getElementById('addProductForm').reset();
    const fileInput = document.getElementById('newProdImageFile');
    if (fileInput) {
        fileInput._base64 = null;
        fileInput._fileName = null;
    }
    const previewContainer = document.getElementById('newProdImagePreview');
    if (previewContainer) {
        previewContainer.innerHTML = `
            <i class="fa-solid fa-cloud-arrow-up"></i>
            <span>Click to select product image file</span>
        `;
    }
}
document.getElementById('addProductForm')?.addEventListener('submit', async function(e){
    e.preventDefault();
    const name=document.getElementById('newProdName').value, sku=document.getElementById('newProdSku').value||'SKU-'+Math.floor(Math.random()*10000),
          cat=document.getElementById('newProdCat').value, price=parseFloat(document.getElementById('newProdPrice').value), stock=parseInt(document.getElementById('newProdStock').value);
    
    // Check if user uploaded an image
    const fileInput = document.getElementById('newProdImageFile');
    let image = null;
    if (fileInput && fileInput._base64) {
        showToast('Uploading product image...');
        const uploadedPath = await uploadImage(fileInput);
        if (uploadedPath) {
            image = uploadedPath;
        }
    }

    // Save to database first
    let dbId = null;
    try {
        const resp = await fetch('/api/products', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, category: cat, price, icon: 'fa-box', stock, sku, image })
        });
        const result = await resp.json();
        if (result.success) {
            dbId = result.id;
        } else {
            showToast('Error: ' + (result.message || 'Failed to save product'), 'error');
            return;
        }
    } catch (err) {
        showToast('Error: Could not reach server to save product', 'error');
        return;
    }
    
    products.unshift({id: dbId, name, cat, price, stock, sku, icon:'fa-box', image:image||null});
    if (typeof renderInventoryTable === 'function') renderInventoryTable();
    if (typeof renderProducts === 'function') renderProducts();
    closeAddProductModal(); showToast('Product added!');
});

// ===================== ADD USER MODAL =====================
let allUsers = [];

async function fetchUsers() {
    try {
        const response = await fetch('/api/users');
        const result = await response.json();
        if (Array.isArray(result)) {
            allUsers = result;
            renderUsersTable();
        }
    } catch (err) {
        console.error('Failed to fetch users:', err);
    }
}

function renderUsersTable() {
    const grid = document.getElementById('staffGrid');
    if (!grid) return;
    grid.innerHTML = '';

    // Update KPI counters
    const managerCount = allUsers.filter(u => u.role === 'Manager').length;
    const staffCount   = allUsers.filter(u => u.role === 'Staff').length;
    const activeCount  = allUsers.filter(u => u.status === 'Active').length;
    const mEl = document.getElementById('kpi-manager-count'); if (mEl) mEl.textContent = managerCount;
    const sEl = document.getElementById('kpi-staff-count');   if (sEl) sEl.textContent = staffCount;
    const aEl = document.getElementById('kpi-active-count');  if (aEl) aEl.textContent = activeCount;

    allUsers.forEach(u => {
        const isManager = u.role === 'Manager';
        const accentColor = isManager ? '#9333EA' : '#10B981';
        const bgFill      = isManager ? '#EDE9FE' : '#D1FAE5';
        const initial      = isManager ? 'M' : u.name.charAt(0).toUpperCase();
        const badgeClass   = isManager ? 'manager' : 'staff';
        const statusColor  = u.status === 'Active' ? 'var(--success-green)' : 'var(--danger-red)';
        const statusIcon   = u.status === 'Active' ? 'fa-circle-check' : 'fa-circle-xmark';
        const safeName     = u.name.replace(/'/g, "\\'");

        const card = document.createElement('div');
        card.className = 'staff-card';
        card.innerHTML = `
            <div class="staff-header">
                <div class="staff-avatar ${badgeClass}">
                    <svg viewBox="0 0 48 48">
                        <circle cx="24" cy="18" r="10" fill="${bgFill}" stroke="${accentColor}" stroke-width="2" />
                        <text x="24" y="24" text-anchor="middle" font-size="16" font-weight="700"
                            fill="${accentColor}">${initial}</text>
                        <path d="M8 40 Q24 48 40 40" stroke="${accentColor}" stroke-width="2"
                            stroke-linecap="round" fill="none" />
                    </svg>
                </div>
                <div class="staff-info">
                    <div class="staff-name">${u.name}</div>
                    <div class="staff-id">ID: USR-${String(u.id).padStart(3, '0')}</div>
                </div>
                <span class="staff-badge ${badgeClass}">${u.role}</span>
            </div>
            <div class="staff-details">
                <div class="staff-detail">
                    <i class="fa-solid fa-user"></i>
                    <span>Username: <strong>${u.username}</strong></span>
                </div>
                <div class="staff-detail">
                    <i class="fa-solid fa-${statusIcon}" style="color:${statusColor};"></i>
                    <span>Status: <strong style="color:${statusColor};">${u.status}</strong></span>
                </div>
            </div>
            <div class="staff-actions">
                <button class="btn-outline" onclick="resetUserPassword(${u.id}, '${safeName}')" title="Reset Password"><i class="fa-solid fa-key"></i> Reset PW</button>
                <button class="btn-outline" onclick="openEditUserModal(${u.id})"><i class="fa-solid fa-pen"></i> Edit</button>
                <button class="btn-outline" style="border-color:var(--danger-red); color:var(--danger-red);" onclick="deleteUser(${u.id}, '${safeName}')"><i class="fa-solid fa-trash"></i> Remove</button>
            </div>`;
        grid.appendChild(card);
    });
}

function openAddUserModal()  { document.getElementById('add-user-modal').style.display='flex'; }
function closeAddUserModal() { document.getElementById('add-user-modal').style.display='none'; document.getElementById('addUserForm').reset(); }
document.getElementById('addUserForm')?.addEventListener('submit', async function(e){
    e.preventDefault();
    const name=document.getElementById('newUserName').value;
    const username=document.getElementById('newUserUsername').value;
    const role=document.getElementById('newUserRole').value;
    const password=document.getElementById('newUserPass').value;
    
    try {
        const resp = await fetch('/api/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, username, password, role })
        });
        const result = await resp.json();
        if (result.success) {
            closeAddUserModal();
            showToast('User added!');
            fetchUsers();
        } else {
            showToast('Error: ' + result.message, 'error');
        }
    } catch (err) {
        showToast('Error adding user', 'error');
    }
});

// ===================== EDIT USER MODAL =====================
function openEditUserModal(id) {
    const user = allUsers.find(u => u.id === id);
    if (!user) return;
    document.getElementById('editUserName').value = user.name;
    document.getElementById('editUserUsername').value = user.username;
    document.getElementById('editUserRole').value = user.role;
    document.getElementById('editUserStatus').value = user.status;
    document.getElementById('editUserModal')._targetId = id;
    document.getElementById('editUserModal').style.display='flex';
}
function closeEditUserModal() { document.getElementById('editUserModal').style.display='none'; }
document.getElementById('editUserForm')?.addEventListener('submit', async function(e){
    e.preventDefault();
    const id = document.getElementById('editUserModal')._targetId;
    const name=document.getElementById('editUserName').value;
    const username=document.getElementById('editUserUsername').value;
    const role=document.getElementById('editUserRole').value;
    const status=document.getElementById('editUserStatus').value;
    
    try {
        const resp = await fetch('/api/users/' + id, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, username, role, status })
        });
        const result = await resp.json();
        if (result.success) {
            closeEditUserModal();
            showToast('User updated!');
            fetchUsers();
        } else {
            showToast('Error: ' + result.message, 'error');
        }
    } catch (err) {
        showToast('Error updating user', 'error');
    }
});

async function deleteUser(id, name) {
    if (!confirm(`Are you sure you want to remove user "${name}"?`)) return;
    try {
        const resp = await fetch('/api/users/' + id, { method: 'DELETE' });
        const result = await resp.json();
        if (result.success) {
            showToast('User removed');
            fetchUsers();
        }
    } catch (err) {
        showToast('Error removing user', 'error');
    }
}

async function resetUserPassword(id, name) {
    if (!confirm(`Reset password for "${name}" to "Welcome123"?`)) return;
    try {
        const resp = await fetch('/api/users/' + id + '/reset', { method: 'PUT' });
        const result = await resp.json();
        if (result.success) {
            showToast('Password reset to Welcome123');
        } else {
            showToast('Error: ' + result.message, 'error');
        }
    } catch (err) {
        showToast('Error resetting password', 'error');
    }
}

// ===================== TOAST =====================
function showToast(msg, type = 'success') {
    const t = document.createElement('div');
    let icon = 'fa-circle-check';
    let bgColor = 'var(--success-green)';
    
    // Auto-detect warning/danger based on message content
    if (msg.includes('Warning') || msg.includes('Error') || type === 'error' || type === 'warning') {
        icon = 'fa-triangle-exclamation';
        bgColor = 'var(--danger-red)'; // Or #EF4444 specifically
    }
    
    t.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${msg}</span>`;
    t.style.cssText = `position:fixed; bottom:20px; right:20px; background:${bgColor}; color:white; padding:12px 24px; border-radius:8px; box-shadow:0 8px 16px rgba(0,0,0,0.15); z-index:9999; font-weight:600; display:flex; align-items:center; gap:8px; transition: transform 0.3s, opacity 0.3s; transform: translateY(0);`;
    
    document.body.appendChild(t);
    setTimeout(() => {
        t.style.opacity = '0';
        t.style.transform = 'translateY(10px) scale(0.95)';
        setTimeout(() => t.remove(), 300);
    }, 3000);
}

// ===================== CLOCK =====================
setInterval(()=>{const el=document.getElementById('clock');if(el)el.innerText=new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});},1000);

// ===================== INIT =====================
updateCartUI();

// Fetch products from DB first, then transactions, then users
fetchProducts();
fetchUsers();

// Restore saved view & tab on reload (only if user was logged in)
(function restoreSession() {
    const savedRole = sessionStorage.getItem('posRole');
    const savedView = sessionStorage.getItem('posView');
    const savedTab  = sessionStorage.getItem('posAdminTab');
    const savedName = sessionStorage.getItem('posUserName') || (savedRole === 'manager' ? 'Store Manager' : 'Jane Doe');

    if (savedRole === 'manager') {
        document.getElementById('admin-user-name').innerText = savedName + ' (Manager)';
    } else if (savedRole === 'staff') {
        document.getElementById('pos-user-name').innerText = savedName + ' (Staff)';
    }

    if (savedRole && savedView && savedView !== 'login') {
        showView(savedView);
        if (savedView === 'admin' && savedTab) {
            switchAdminTab(savedTab);
        }
    } else if (savedRole === 'manager') {
        showView('admin');
        switchAdminTab('dashboard');
    } else if (savedRole === 'staff') {
        showView('pos');
    } else {
        document.body.classList.add('home-active');
    }
})();

async function fetchTransactions() {
    try {
        const response = await fetch('/api/sales');
        const result = await response.json();
        
        if (result.success) {
            allTransactions = result.data.map(row => {
                let d = new Date(row.date);
                let dateString = "Today, " + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                return {
                    id: row.orderId,
                    cashier: row.cashierName,
                    customer: "Walk-in Customer", 
                    date: isNaN(d) ? row.date : dateString, 
                    method: "Cash",
                    methodIcon: "fa-solid fa-money-bill",
                    items: row.items || "Store Item(s)",
                    amount: row.cartTotal,
                    ts: isNaN(d) ? Date.now() : d.getTime(),
                    status: "Completed"
                };
            });

            updateDashboardAndInventoryOnSale([], 0);
        }
    } catch (error) {
        updateDashboardAndInventoryOnSale([], 0); // Render empty shell if server is off
    }
}

fetchTransactions();

// ===================== CLEARANCE SALE FEATURE =====================
let clearanceActive = true;
let clearanceThresholdDate = new Date();
clearanceThresholdDate.setDate(clearanceThresholdDate.getDate() - 14);

function toggleClearanceFeature(isActive) {
    clearanceActive = isActive;
    showToast(`Clearance feature ${isActive ? 'enabled' : 'disabled'}.`);
    updateClearanceUI();
}

function getProductSales(name, days) {
    let sales = 0;
    const threshold = new Date();
    threshold.setDate(threshold.getDate() - days);
    
    allTransactions.forEach(t => {
        if (t.status === 'Refunded') return;
        if (new Date(t.ts) >= threshold) {
            const itemsArr = t.items.split(',');
            itemsArr.forEach(iStr => {
                const match = iStr.trim().match(/(.+?)(?: x(\d+))?$/);
                if (match && match[1].trim() === name) {
                    sales += parseInt(match[2] || 1);
                }
            });
        }
    });
    return sales;
}

function forceClearanceScan() {
    showToast('Scanning inventory for slow moving items...', 'success');

    const tbody = document.getElementById('clearanceBody');
    if (!tbody) return;
    tbody.innerHTML = '';

    let slowCount = 0;
    window._clearanceItems = []; // Store items for selection

    products.forEach(p => {
        const mockAgeDays = p._mockAge || Math.floor(Math.random() * 95) + 5;
        p._mockAge = mockAgeDays;
        const recentSales = getProductSales(p.name, 14);

        let trigger = '';
        if (recentSales <= 2) trigger = `Low Sales (${recentSales} in 14d)`;
        if (mockAgeDays >= 30) {
            trigger = trigger ? trigger + ` & Age (${mockAgeDays}d)` : `Age (${mockAgeDays}d)`;
        }

        if (trigger) {
            slowCount++;
            window._clearanceItems.push(p.id);

            if (!p.originalPrice) p.originalPrice = p.price;
            const currentDisc = p.clearance ? Math.round((1 - (p.price / p.originalPrice)) * 100) : 0;

            let statusHtml = p.clearance ?
                `<span class="status-pill status-instock" style="background:#D1FAE5; color:#047857;"><i class="fa-solid fa-check"></i> Active</span>` :
                `<span class="status-pill status-pending" style="background:#F1F5F9; color:#64748B;">Not Set</span>`;

            const finalPrice = p.clearance ? p.price : p.originalPrice;

            const tr = document.createElement('tr');
            tr.dataset.productId = p.id;
            tr.innerHTML = `
                <td><input type="checkbox" class="clearance-checkbox" value="${p.id}" onchange="updateSelectedCount()"></td>
                <td><div style="font-weight:600;">${p.name}</div><div style="font-size:0.8rem; color:var(--text-muted);">SKU: ${p.sku || 'N/A'}</div></td>
                <td style="color:var(--text-muted);">${p.cat}</td>
                <td><span style="font-size:0.8rem; background:var(--muted-bg); padding:0.25rem 0.5rem; border-radius:4px;">${trigger}</span></td>
                <td>₱${p.originalPrice.toFixed(2)}</td>
                <td>
                    <select class="discount-select" data-product-id="${p.id}" onchange="updateClearanceDiscount(${p.id}, this.value)" style="padding:0.35rem; border-radius:4px; border:1px solid var(--border-color); font-size:0.85rem;">
                        <option value="0" ${currentDisc === 0 ? 'selected' : ''}>No Discount</option>
                        <option value="10" ${currentDisc === 10 ? 'selected' : ''}>10% Off</option>
                        <option value="20" ${currentDisc === 20 ? 'selected' : ''}>20% Off</option>
                        <option value="30" ${currentDisc === 30 ? 'selected' : ''}>30% Off</option>
                        <option value="50" ${currentDisc === 50 ? 'selected' : ''}>50% Off</option>
                    </select>
                </td>
                <td style="font-weight:700; color:${p.clearance ? '#E11D48' : 'var(--text-main)'};">₱${finalPrice.toFixed(2)}</td>
                <td id="clearance-status-${p.id}">${statusHtml}</td>
            `;
            tbody.appendChild(tr);
        }
    });

    document.getElementById('clearanceSlowCount').textContent = slowCount;
    if (slowCount === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:3rem; color:var(--text-muted);"><i class="fa-solid fa-check-circle" style="font-size:2rem; margin-bottom:1rem; display:block;"></i>No slow-moving items detected. All inventory is moving well!</td></tr>`;
    }

    updateSelectedCount();
    checkWeeklyVolume();
    updateClearanceCounts();
}

function updateSelectedCount() {
    const checked = document.querySelectorAll('.clearance-checkbox:checked');
    const count = checked.length;
    document.getElementById('selectedCount').textContent = count + ' selected';
    document.getElementById('selectAllClearance').checked = count > 0 && count === document.querySelectorAll('.clearance-checkbox').length;
    document.getElementById('headerSelectAll').checked = document.getElementById('selectAllClearance').checked;
}

function toggleSelectAllClearance(checked) {
    document.querySelectorAll('.clearance-checkbox').forEach(cb => cb.checked = checked);
    document.getElementById('selectAllClearance').checked = checked;
    document.getElementById('headerSelectAll').checked = checked;
    updateSelectedCount();
}

function applyBulkDiscount() {
    const discount = document.getElementById('bulkDiscount').value;
    if (!discount) {
        showToast('Please select a discount percentage', 'error');
        return;
    }

    const checked = document.querySelectorAll('.clearance-checkbox:checked');
    if (checked.length === 0) {
        showToast('Please select items to apply discount', 'error');
        return;
    }

    checked.forEach(cb => {
        const productId = parseInt(cb.value);
        const select = document.querySelector(`select[data-product-id="${productId}"]`);
        if (select) {
            select.value = discount;
            updateClearanceDiscount(productId, discount);
        }
    });

    showToast(`Applied ${discount}% discount to ${checked.length} items`, 'success');
    updateSelectedCount();
}

function removeSelectedFromClearance() {
    const checked = document.querySelectorAll('.clearance-checkbox:checked');
    if (checked.length === 0) {
        showToast('Please select items to remove', 'error');
        return;
    }

    checked.forEach(cb => {
        const productId = parseInt(cb.value);
        const select = document.querySelector(`select[data-product-id="${productId}"]`);
        if (select) {
            select.value = '0';
            updateClearanceDiscount(productId, '0');
        }
    });

    showToast(`Removed ${checked.length} items from clearance`, 'success');
    updateSelectedCount();
}

function updateClearanceCounts() {
    const activeCount = products.filter(p => p.clearance).length;
    document.getElementById('clearanceActiveCount').textContent = activeCount;
    updatePOSClearanceAlert();
}

function updatePOSClearanceAlert() {
    const alert = document.getElementById('pos-clearance-alert');
    const clearancePill = document.querySelector('.clearance-pill');
    const activeCount = products.filter(p => p.clearance).length;

    // Show/hide the clearance pill in category bar
    if (clearancePill) {
        clearancePill.style.display = activeCount > 0 ? 'inline-flex' : 'none';
    }

    // Show/hide the alert banner in POS
    if (alert) {
        alert.style.display = activeCount > 0 ? 'flex' : 'none';
    }
}

function updateClearanceDiscount(productId, discountPct) {
    const p = products.find(x => x.id === productId);
    if (!p) return;

    if (!p.originalPrice) p.originalPrice = p.price;
    const discount = parseInt(discountPct);

    if (discount > 0) {
        p.price = p.originalPrice * (1 - discount / 100);
        p.clearance = true;
    } else {
        p.price = p.originalPrice;
        p.clearance = false;
    }

    // Update just this row's UI instead of full re-render
    const statusCell = document.getElementById(`clearance-status-${p.id}`);
    const row = document.querySelector(`tr[data-product-id="${p.id}"]`);
    if (row && statusCell) {
        const priceCell = row.querySelector('td:nth-child(7)');
        if (priceCell) {
            priceCell.textContent = `₱${p.price.toFixed(2)}`;
            priceCell.style.color = p.clearance ? '#E11D48' : 'var(--text-main)';
        }

        statusCell.innerHTML = p.clearance ?
            `<span class="status-pill status-instock" style="background:#D1FAE5; color:#047857;"><i class="fa-solid fa-check"></i> Active</span>` :
            `<span class="status-pill status-pending" style="background:#F1F5F9; color:#64748B;">Not Set</span>`;
    }

    updateClearanceCounts();
    updateClearanceUI();
    showToast(`Updated ${p.name}: ${discount > 0 ? discount + '% off' : 'removed from clearance'}`);

    // Refresh POS Grid if active
    if (document.getElementById('pos-view').style.display === 'flex' || document.getElementById('pos-view').style.display === 'block') {
        renderProducts();
    }
}

function checkWeeklyVolume() {
    // "Traffic-Based Activation": check if week volume is high -> turn on clearance pill
    const thisWeekTotal = reportsDataSets.week.data.reduce((a,b)=>a+b,0);
    const threshold = 5000; // Mock threshold
    const volStatusEl = document.getElementById('clearanceVolumeStatus');
    
    if (volStatusEl) {
        if (thisWeekTotal > threshold) {
            volStatusEl.innerHTML = `<span style="color:var(--success-green);"><i class="fa-solid fa-arrow-trend-up"></i> High (₱${thisWeekTotal.toLocaleString()})</span>`;
        } else {
            volStatusEl.innerHTML = `<span style="color:var(--danger-red);"><i class="fa-solid fa-arrow-trend-down"></i> Low (₱${thisWeekTotal.toLocaleString()})</span>`;
        }
    }
    updateClearanceUI();
}

function updateClearanceUI() {
    const activeCount = products.filter(p => p.clearance).length;
    const countEl = document.getElementById('clearanceActiveCount');
    if (countEl) countEl.textContent = activeCount;
    
    // Check if clearance should be shown in POS (active toggle AND high traffic)
    const thisWeekTotal = reportsDataSets.week.data ? reportsDataSets.week.data.reduce((a,b)=>a+b,0) : Infinity; // Fallback so we can test
    const threshold = 5000;
    
    const pill = document.querySelector('.clearance-pill');
    if (pill) {
        if (clearanceActive && thisWeekTotal > threshold && activeCount > 0) {
            pill.style.display = 'inline-block';
        } else {
            pill.style.display = 'none';
            // if currently viewing clearance, reset
            if (currentCategory === 'Clearance') {
                filterProducts('All Items', document.querySelectorAll('.category-pill')[1]);
            }
        }
    }
}
// Add to search index
searchIndex.push({ label:'Clearance Sale', action:() => switchAdminTab('clearance') });

// Set home-active on page load since home is the default view
// End of file
