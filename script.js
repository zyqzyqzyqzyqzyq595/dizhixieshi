// 在 script.js 顶部或 mapModule 外部定义辅助函数
const timeUtils = {
    // 格式化为 YYYY-MM-DDTHH:mm
    formatISO(d) {
        const offset = d.getTimezoneOffset() * 60000;
        return new Date(d - offset).toISOString().slice(0, 16);
    },
    // 限制所有时间输入框的最大值为当前时刻
    updateMaxConstraints() {
        const nowStr = this.formatISO(new Date());
        ['date-start', 'date-end', 'an-start', 'an-end'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.setAttribute('max', nowStr);
        });
    }
};


const backgroundModule = {
    init() {
        const canvas = document.getElementById('bg-canvas'),
            ctx = canvas.getContext('2d');
        let pts = [];
        const res = () => {
            canvas.width = window.innerWidth;
            canvas.height = window.innerHeight;
        };
        window.addEventListener('resize', res);
        res();
        for (let i = 0; i < 90; i++) pts.push({
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height,
            vx: (Math.random() - 0.5) * 0.5,
            vy: (Math.random() - 0.5) * 0.5
        });
        const drw = () => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            pts.forEach(p1 => {
                p1.x += p1.vx;
                p1.y += p1.vy;
                if (p1.x < 0 || p1.x > canvas.width) p1.vx *= -1;
                if (p1.y < 0 || p1.y > canvas.height) p1.vy *= -1;
                ctx.beginPath();
                ctx.arc(p1.x, p1.y, 2, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(133, 198, 241, 0.4)';
                ctx.fill();
                pts.forEach(p2 => {
                    let d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
                    if (d < 180) {
                        ctx.strokeStyle = `rgba(133, 198, 241, ${0.12 - d / 1500})`;
                        ctx.lineWidth = 0.6;
                        ctx.beginPath();
                        ctx.moveTo(p1.x, p1.y);
                        ctx.lineTo(p2.x, p2.y);
                        ctx.stroke();
                    }
                });
            });
            requestAnimationFrame(drw);
        };
        drw();
    }
};

const headerModule = {
    init() {
        setInterval(() => {
            const now = new Date();
            document.getElementById('header-clock').innerText = now.toLocaleString();
        }, 1000);
    }
};


/*抽屉逻辑*/
const mapFilterModule = {
    activeTypes: new Set(),
    isOpen: false,
    selectedRegions: ['全部'],
    selectedPoints: [],
    allTypes: ['GNSS', 'DEEP', 'RADAR', 'SURFACE', 'CRACK', 'FIRE', 'WATER', 'GROUND', 'STRESS', 'VIB', 'SAT'],

    // 区域中心点坐标（用于扇面照射方向自动校准）
    regionCoordinates: {
        '北帮': { x: 1500, y: 400 },
        '南帮': { x: 1500, y: 2100 },
        '西帮': { x: 450, y: 1250 },
        '东帮': { x: 2550, y: 1250 },
        '中央区': { x: 1500, y: 1250 }
    },

    // 雷达照射关系表
radarTargetMapping: {
        '西帮': ['东帮'],      // 位于西边的雷达，照射目标是东帮的监测点
        '东帮': ['西帮'],      // 位于东边的雷达，照射目标是西帮的监测点
        '南帮': ['北帮'],      // 位于南边的雷达，照射目标是北帮的监测点
        '北帮': ['南帮'],      // 位于北边的雷达，照射目标是南帮的监测点
        '中央区': ['中央区', '北帮', '南帮'] // 中央区雷达覆盖范围较广
    },

init() {
        window.addEventListener('click', (e) => {
            if (!e.target.closest('.filter-group') && !e.target.closest('.custom-dropdown-content')) {
                document.querySelectorAll('.custom-dropdown-content').forEach(d => d.style.display = 'none');
            }
        });
        // 初始状态：全选区域，开启 GNSS
this.selectedRegions = ['全部', '北帮', '南帮', '东帮', '西帮', '中央区'];

    // 【修改点】：将初始化点位过滤改为 SURFACE
    this.selectedPoints = Object.keys(mapModule.pMeta).filter(id => mapModule.pMeta[id].type === 'SURFACE');
    this.activeTypes.clear(); // 清除可能存在的默认值
    this.activeTypes.add('SURFACE');

    this.syncUI();
        },

    toggleDropdown(id, e) {

        if (e) e.stopPropagation();
        const el = document.getElementById(id);
        if (!el) return;

        const isCurrentlyShow = el.style.display === 'block';

        // 1. 关闭所有其他下拉框
        document.querySelectorAll('.custom-dropdown-content').forEach(d => {
            d.style.display = 'none';
        });

        // 2. 切换当前显示状态
        el.style.display = isCurrentlyShow ? 'none' : 'block';

        // 3. 边界自动校准逻辑
        if (el.style.display === 'block') {
            const rect = el.getBoundingClientRect();
            // 如果右侧超出屏幕，则右对齐（向左展开）
            if (rect.right > window.innerWidth) {
                el.style.left = 'auto';
                el.style.right = '0';
            } else {
                el.style.left = '0';
                el.style.right = 'auto';
            }

            // 4. 执行数据渲染
            if (id === 'map-point-dropdown') {
                this.renderPoints(document.getElementById('map-point-input').value);
            } else if (id === 'map-region-dropdown') {
                this.renderRegions();
            }
        }
    },

    // 抽屉显隐控制
toggleDrawer() {
        this.isOpen = !this.isOpen;
        const drawer = document.getElementById('device-drawer');
        const arrow = document.getElementById('drawer-arrow');
        if (drawer) drawer.classList.toggle('active', this.isOpen);
        if (arrow) arrow.innerText = this.isOpen ? '▼' : '▲';
    },

// 核心切换逻辑
toggle(type, el) {
        if (type === '全部') {
            const isFull = this.activeTypes.size === this.allTypes.length;
            if (isFull) {
                this.activeTypes.clear();
                this.removeRadarClouds();
                this.removeSatLayer();
                mapModule.selectedMapTypes = mapModule.selectedMapTypes.filter(t => t !== 'uav');
            } else {
                this.allTypes.forEach(t => this.activeTypes.add(t));
                this.renderSatLayer(); // 开启全部时同步显示卫星绿色层
            }
        } else {
            if (this.activeTypes.has(type)) {
                this.activeTypes.delete(type);
                if (type === 'SAT') this.removeSatLayer();
                if (type === 'RADAR') {
                    this.removeRadarClouds();
                    const plus = document.querySelector('.radar-plus');
                    if (plus) plus.classList.remove('cloud-active');
                }
            } else {
                this.activeTypes.add(type);
                if (type === 'SAT') this.renderSatLayer();
            }
        }
        this.syncUI();
    },

    // --- 遥感卫星：渲染全域绿色遮罩层 ---
    renderSatLayer() {
        this.removeSatLayer();
        const canvas = document.getElementById('map-canvas');
        const overlay = document.createElement('div');
        overlay.className = 'sat-green-overlay';
        overlay.id = 'sat-overlay';
        canvas.appendChild(overlay);
    },

    removeSatLayer() {
        const el = document.getElementById('sat-overlay');
        if (el) el.remove();
    },

toggleRadarCloud(event, el) {
        if (event) event.stopPropagation();
        if (!this.activeTypes.has('RADAR')) return; // 没开雷达点，不能开云图
        el.classList.toggle('cloud-active');
        this.syncUI();
    },

// 核心渲染函数优化
renderRadarClouds() {
        this.removeRadarClouds();
        const canvas = document.getElementById('map-canvas');
        const radarPoints = document.querySelectorAll('.point-obj.type-RADAR');

        // 判定：如果顶栏勾选了“全部区域”，云图覆盖全图；否则只照射选定区域
        const isFullMap = this.selectedRegions.includes('全部');

        radarPoints.forEach(p => {
            if (p.style.display === 'none') return;
            const meta = mapModule.pMeta[p.id];
            const fan = document.createElement('div');
            fan.className = 'radar-fan-layer';
            fan.style.left = (parseFloat(p.style.left) + 16 - 1400) + 'px';
            fan.style.top = (parseFloat(p.style.top) + 16 - 2800) + 'px';

            // 方向逻辑：全选区域时指向中央区(全覆盖感)，单选时指向特定中心
            const targetRegion = isFullMap ? '中央区' : (this.selectedRegions.find(r => r !== '全部') || '中央区');
            const targetPos = { '北帮':{x:1500,y:2100}, '南帮':{x:1500,y:400}, '东帮':{x:450,y:1250}, '西帮':{x:2550,y:1250}, '中央区':{x:1500,y:1250} }[meta.region];

            const dx = targetPos.x - parseFloat(p.style.left), dy = targetPos.y - parseFloat(p.style.top);
            let angle = Math.atan2(dy, dx) * (180 / Math.PI) + 90;
            fan.style.transform = `rotate(${angle}deg)`;
            fan.innerHTML = `<div class="radar-fan-label" style="transform:rotate(${-angle}deg)">${meta.deviceId} 监控[${isFullMap?'全域':targetRegion}]</div>`;
            canvas.appendChild(fan);
        });
    },

    removeRadarClouds() {
        document.querySelectorAll('.radar-fan-layer').forEach(el => el.remove());
    },

    // 更新抽屉按钮的勾选标识样式
updateUI() {
    const allTypesList = ['GNSS', 'DEEP', 'RADAR', 'SURFACE', 'CRACK', 'FIRE', 'WATER', 'GROUND', 'STRESS', 'VIB', 'SAT'];

    document.querySelectorAll('.filter-item').forEach(item => {
        const isAllBtn = item.classList.contains('all-btn');
        let isActive = false;

        if (isAllBtn) {
            // “全部显示”按钮：当选中类型数量覆盖所有类型时高亮
            isActive = (this.activeTypes.size >= allTypesList.length);
        } else {
            // 普通按钮：通过获取 onclick 属性中的字符串参数（如 'DEEP'）进行精准匹配
            const onClickAttr = item.getAttribute('onclick') || '';
            const match = onClickAttr.match(/'([^']+)'/);
            if (match && match[1]) {
                const typeKey = match[1];
                isActive = this.activeTypes.has(typeKey);
            }
        }

        item.classList.toggle('checked', isActive);
    });
},

    updateVisibility() {
        const selRegs = this.selectedRegions || ['全部'];
        document.querySelectorAll('.point-obj').forEach(p => {
            const meta = mapModule.pMeta[p.id];
            if (!meta) return;
            const isTypeMatch = this.activeTypes.has(meta.type);
            const isRegionMatch = selRegs.includes('全部') || selRegs.includes(meta.region);

            if (isTypeMatch && isRegionMatch) {
                p.style.display = 'block';
                if (meta.alarmIdx === 0 && meta.isOnline) p.classList.add('point-glow-active');
            } else {
                p.style.display = 'none';
                p.classList.remove('point-glow-active');
            }
        });
    },




/* --- 修改 mapFilterModule.handleGlobalClick --- */
handleGlobalClick(e) {
    const configs = [
        { btnId: 'map-region-btn', panelId: 'map-region-dropdown' },
        { btnId: 'map-point-input', panelId: 'map-point-dropdown' },
        { btnId: 'map-view-btn', panelId: 'map-view-dropdown' }
    ];

    configs.forEach(cfg => {
        const btn = document.getElementById(cfg.btnId);
        const panel = document.getElementById(cfg.panelId);
        if (panel && panel.style.display === 'block') {
            if (!btn.contains(e.target) && !panel.contains(e.target)) {
                // 仅隐藏面板，不要在这里调用 handlePointInput()
                panel.style.display = 'none';

                // 关键修复：删除下面这一行逻辑，防止关闭时清空数据
                // if (cfg.panelId === 'map-point-dropdown') this.handlePointInput();
            }
        }
    });
},

toggleDropdown(id, e) {
        if (e) e.stopPropagation();
        const el = document.getElementById(id);
        if (!el) return;

        const isShow = el.style.display === 'block';

        // 关闭所有其他下拉框
        document.querySelectorAll('.custom-dropdown-content').forEach(d => {
            d.style.display = 'none';
        });

        // 切换当前显示状态
        el.style.display = isShow ? 'none' : 'block';

        // 自动校准：如果下拉框超出屏幕右侧，则向左对齐
        if (el.style.display === 'block') {
            const rect = el.getBoundingClientRect();
            if (rect.right > window.innerWidth) {
                el.style.left = 'auto';
                el.style.right = '0';
            }

            // 渲染数据
            if (id === 'map-point-dropdown') {
                this.renderPoints('');
            } else if (id === 'map-region-dropdown') {
                this.renderRegions();
            }
        }
    },

handleItemClick(el, event, type) {
    // 阻止冒泡，防止触发全局点击关闭逻辑
    if (event) event.stopPropagation();

    if (event.target.tagName === 'INPUT') return;
    const cb = el.querySelector('input[type="checkbox"]');
    if (cb) {
        cb.checked = !cb.checked;
        type === 'region' ? this.handleRegionChange(cb) : this.handlePointChange(cb);
    }
},

    formatLabel(list) {
        if (!list || list.length === 0) return null;
        return list.length <= 2 ? list.join('、') : list.slice(0, 2).join('、') + '...';
    },

renderRegions() {
        const regions = ['全部', '北帮', '南帮', '东帮', '西帮', '中央区'];
        const container = document.getElementById('map-region-dropdown');
        if (!container) return;
        container.innerHTML = regions.map(reg => `
            <div class="custom-dropdown-item" onclick="mapFilterModule.handleItemClick(this, event, 'region')">
                <input type="checkbox" value="${reg}" ${this.selectedRegions.includes(reg) ? 'checked' : ''} onchange="mapFilterModule.handleRegionChange(this)">
                <span style="${reg === '全部' ? 'font-weight:bold; color:#1c3d90;' : ''}">${reg}</span>
            </div>
        `).join('');
    },

// 请在 mapFilterModule 和 analysisModule 中分别更新该函数
// 替换 mapFilterModule 里的 getDisplayPoints 函数
getDisplayPoints(filterVal = '') {
    const allSurface = Object.keys(mapModule.pMeta)
        .filter(id => mapModule.pMeta[id].type === 'SURFACE')
        .map(id => ({ id, ...mapModule.pMeta[id] }));

    let list = [];
    if (this.selectedRegions.length === 0 || this.selectedRegions.includes('全部')) {
        list = allSurface;
    } else {
        const cleanRegions = this.selectedRegions.filter(r => r !== '全部');
        list = allSurface.filter(p => cleanRegions.includes(p.region));
    }

    // 【核心新增】：按照指定的业务类型顺序进行分组排列
    const categoryOrder = ['裂缝写实', '出水点写实', '地质构造', '岩层分界面'];
    list.sort((a, b) => {
        // 获取分类索引（权重）
        const catA = categoryOrder.findIndex(cat => a.deviceId.startsWith(cat));
        const catB = categoryOrder.findIndex(cat => b.deviceId.startsWith(cat));

        // 如果分类不同，按分类顺序排
        if (catA !== catB) return catA - catB;

        // 如果分类相同，按编号数字大小排序（防止出现 1, 10, 2 的情况）
        const numA = parseInt(a.deviceId.match(/\d+$/)?.[0] || 0);
        const numB = parseInt(b.deviceId.match(/\d+$/)?.[0] || 0);
        return numA - numB;
    });

    if (filterVal && filterVal !== '全部' && !filterVal.includes('、')) {
        list = list.filter(p =>
            p.deviceId.includes(filterVal)
        );
    }
    return list;
},

    renderPoints(filterVal = '') {
        const container = document.getElementById('map-point-dropdown');
        if (!container) return;

        const displayList = this.getDisplayPoints(filterVal);
        const isAllChecked = displayList.length > 0 && displayList.every(p => this.selectedPoints.includes(p.id));

        const allHtml = `
            <div class="custom-dropdown-item"
                 style="border-bottom: 1px solid #eee; margin-bottom: 5px;"
                 onmousedown="event.preventDefault()"
                 onclick="mapFilterModule.handleItemClick(this, event, 'point')">
                <input type="checkbox" value="全部" ${isAllChecked ? 'checked' : ''} onchange="mapFilterModule.handlePointChange(this)">
                <span style="font-weight:bold; color:#1c3d90;">全部</span>
            </div>
        `;

        const itemsHtml = displayList.map(p => `
            <div class="custom-dropdown-item"
                 onmousedown="event.preventDefault()"
                 onclick="mapFilterModule.handleItemClick(this, event, 'point')">
                <input type="checkbox" value="${p.id}"
                       ${this.selectedPoints.includes(p.id) ? 'checked' : ''}
                       onchange="mapFilterModule.handlePointChange(this)">
                <span>${p.deviceId} <small style="color:#999">(${p.region})</small></span>
            </div>
        `).join('');

        container.innerHTML = displayList.length > 0 ? (allHtml + itemsHtml) : '<div style="padding:10px; color:#999; text-align:center;">该区域暂无监测点</div>';
    },

    // 核心更新：当选择区域时，自动勾选区域内全部监测点
/* --- 请在 script.js 中找到并完整替换 mapFilterModule.handleRegionChange 函数 --- */
handleRegionChange(cb) {
    const val = cb.value;
    const allRegions = ['北帮', '南帮', '东帮', '西帮', '中央区'];
    const allSurfaceIds = Object.keys(mapModule.pMeta).filter(id => mapModule.pMeta[id].type === 'SURFACE');

    if (val === '全部') {
        if (cb.checked) {
            this.selectedRegions = ['全部', ...allRegions];
            this.selectedPoints = [...allSurfaceIds];
        } else {
            this.selectedRegions = [];
            this.selectedPoints = [];
        }
    } else {
        if (cb.checked) {
            if (this.selectedRegions.includes('全部')) {
                this.selectedRegions = [];
                this.selectedPoints = [];
            }
            if (!this.selectedRegions.includes(val)) {
                this.selectedRegions.push(val);
                // 修复：使用 allSurfaceIds 过滤
                const regionPoints = allSurfaceIds.filter(id => mapModule.pMeta[id].region === val);
                regionPoints.forEach(id => {
                    if (!this.selectedPoints.includes(id)) this.selectedPoints.push(id);
                });
            }
            const activeSub = this.selectedRegions.filter(r => r !== '全部');
            if (activeSub.length === allRegions.length) this.selectedRegions.push('全部');
        } else {
            this.selectedRegions = this.selectedRegions.filter(r => r !== val && r !== '全部');
            const regionPoints = allSurfaceIds.filter(id => mapModule.pMeta[id].region === val);
            this.selectedPoints = this.selectedPoints.filter(id => !regionPoints.includes(id));
        }
    }
    this.syncUI();
},

// 1. 修改区域切换逻辑：移除 syncUI() 触发
handleRegionToggle(val, cb) {
    if (val === '全部') {
        this.selectedRegions = cb.checked ? ['全部', '北帮', '南帮', '西帮', '东帮', '中央区'] : [];
    } else {
        if (cb.checked) {
            if (!this.selectedRegions.includes(val)) this.selectedRegions.push(val);
        } else {
            this.selectedRegions = this.selectedRegions.filter(r => r !== val && r !== '全部');
        }
    }
    this.renderRegionSelector();
    this.updateRegionButtonLabel();
    // 关键修改：此处不再调用 syncUI()，选择区域不改变地图结果
},

// 2. 修改监测点切换逻辑：实现限定区域全选并触发 syncUI()
handlePointChange(cb) {
    const val = cb.value;
    // 获取当前受区域筛选影响的可见点位列表
    const currentVisibleList = this.getDisplayPoints('');
    const currentVisibleIds = currentVisibleList.map(p => p.id);

    if (val === '全部') {
        if (cb.checked) {
            // 全选：仅勾选当前可见区域内的点
            currentVisibleList.forEach(p => {
                if (!this.selectedPoints.includes(p.id)) this.selectedPoints.push(p.id);
            });
        } else {
            // 取消全选：仅取消当前可见区域内的点
            this.selectedPoints = this.selectedPoints.filter(id => !currentVisibleIds.includes(id));
        }
    } else {
        if (cb.checked) {
            if (!this.selectedPoints.includes(val)) this.selectedPoints.push(val);
        } else {
            this.selectedPoints = this.selectedPoints.filter(p => p !== val);
        }
    }

    this.syncUI(); // 在此处触发结果：更新地图点位显示
},

    filterPointList(val) {
        this.renderPoints(val);
    },

// 在 script.js 中找到 mapFilterModule.handlePointInput 的解析部分进行替换
handlePointInput() {
    const input = document.getElementById('map-point-input');
    if (!input) return;
    const val = input.value.trim();
    // 获取所有地质写实点位
    const allSurface = Object.keys(mapModule.pMeta).filter(id => mapModule.pMeta[id].type === 'SURFACE');
    const allRegions = ['北帮', '南帮', '东帮', '西帮', '中央区'];

    if (val === '' || val === '全部' || val === '全部写实') {
        if (val === '全部' || val === '全部写实') {
            this.selectedPoints = [...allSurface];
            this.selectedRegions = ['全部', ...allRegions];
        } else {
            this.selectedPoints = [];
            this.selectedRegions = [];
        }
        this.syncUI();
        return;
    }

    const parts = val.split(/[、,，\s]/).map(p => p.trim()).filter(p => p !== '');
    const newSelectedPoints = [];
    const newSelectedRegions = [];

parts.forEach(part => {
        // 修改点：支持中文名称直接匹配
        const matchedId = allSurface.find(id => mapModule.pMeta[id].deviceId.includes(part));
        if (matchedId) {
            newSelectedPoints.push(matchedId);
            const meta = mapModule.pMeta[matchedId];
            if (!newSelectedRegions.includes(meta.region)) newSelectedRegions.push(meta.region);
        }
    });
    this.selectedPoints = newSelectedPoints;
    this.selectedRegions = newSelectedRegions;
    if (this.selectedRegions.length === 5) this.selectedRegions.push('全部');
    this.syncUI();
},

/* 核心同步函数 */
// 在 script.js 中找到 mapFilterModule.syncUI 并修改
syncUI() {
    this.renderRegions();
    this.renderPoints('');
    this.updateLabels();
    this.updateDrawerStyles();

    const isFullRegionSelected = this.selectedRegions.includes('全部');

    document.querySelectorAll('.point-obj').forEach(p => {
        const meta = mapModule.pMeta[p.id];
        if (!meta) return;

        const isTypeActive = this.activeTypes.has(meta.type);
        let isVisibilityMatch = false;

        // 区域匹配逻辑
        if (meta.type === 'RADAR') {
            const targets = this.radarTargetMapping[meta.region] || [];
            isVisibilityMatch = isFullRegionSelected || this.selectedRegions.some(reg => targets.includes(reg));
        } else {
            // SURFACE 点位按物理位置匹配选中的区域
            isVisibilityMatch = isFullRegionSelected || this.selectedRegions.includes(meta.region);
        }

        // 【关键修改】：将点位勾选校验从 GNSS 转移到 SURFACE
        // 只有当点位类型是 SURFACE 时，才检查它是否在 selectedPoints 数组中
        const isPointChecked = (meta.type === 'SURFACE') ? this.selectedPoints.includes(p.id) : true;

        // 最终显示判定：类型激活 && 区域匹配 && 下拉框勾选
        p.style.display = (isVisibilityMatch && isTypeActive && isPointChecked) ? 'block' : 'none';
    });

    // 雷达云图逻辑保持不变
    const plusBtn = document.querySelector('.radar-plus');
    if (this.activeTypes.has('RADAR') && plusBtn && plusBtn.classList.contains('cloud-active')) {
        this.renderRadarClouds();
    } else {
        this.removeRadarClouds();
    }
},

updateLabels() {
    const regLabel = document.getElementById('map-region-label');
    if (regLabel) {
        const active = this.selectedRegions.filter(r => r !== '全部');
        regLabel.innerText = (this.selectedRegions.includes('全部') && active.length >= 5) ?
                             '全部区域' : (this.formatLabel(active) || '选择区域');
    }

    const pointInput = document.getElementById('map-point-input');
    if (pointInput) {
        // 【修改点】：统计 SURFACE 类型总数用于判断是否显示“全部监测点”
        const allSurface = Object.keys(mapModule.pMeta).filter(id => mapModule.pMeta[id].type === 'SURFACE');
        if (this.selectedPoints.length > 0 && this.selectedPoints.length === allSurface.length) {
            pointInput.value = '全部写实';
        } else {
            const names = this.selectedPoints.map(id => mapModule.pMeta[id].deviceId);
            pointInput.value = names.join('、');
        }
    }
},

        updateDrawerStyles() {
            document.querySelectorAll('.filter-item').forEach(item => {
                const onClickAttr = item.getAttribute('onclick') || '';
                const match = onClickAttr.match(/'([^']+)'/);
                if (match) {
                    const typeKey = match[1];
                    const isActive = (typeKey === '全部') ?
                                     (this.activeTypes.size === this.allTypes.length) :
                                     this.activeTypes.has(typeKey);
                    item.classList.toggle('checked', isActive);
                }
            });
        },
    applyFilter() {
        const points = document.querySelectorAll('.point-obj');
        const activeRegions = this.selectedRegions.filter(r => r !== '全部');
        const hasRegionConstraint = activeRegions.length > 0;

        points.forEach(p => {
            const meta = mapModule.pMeta[p.id];
            if (!meta) return;

            // --- 修改核心：如果类型是遥感卫星（SAT），则不显示任何点位 ---
            if (meta.type === 'SAT') {
                p.style.display = 'none';
                return;
            }

            const isTypeMatch = this.activeTypes.has(meta.type);
            let isRegionMatch = true;

            if (meta.type === 'RADAR') {
                if (hasRegionConstraint) {
                    const coverage = this.radarCoverageMap[meta.region] || [];
                    isRegionMatch = activeRegions.some(reg => coverage.includes(reg));
                }
            } else {
                isRegionMatch = !hasRegionConstraint || activeRegions.includes(meta.region);
            }

            const isPointMatch = (meta.type !== 'GNSS' || this.selectedPoints.length === 0 || this.selectedPoints.includes(p.id));

            if (isTypeMatch && isRegionMatch && isPointMatch) {
                p.style.display = 'block';
                if (meta.alarmIdx === 0 && meta.isOnline) p.classList.add('point-glow-active');
            } else {
                p.style.display = 'none';
                p.classList.remove('point-glow-active');
            }
        });

        const plusBtn = document.querySelector('.radar-plus.cloud-active');
        if (plusBtn) this.renderRadarClouds();
        mapModule.triggerFlash();
    },
        };


const profileModule = {
    isDrawing: false,
    selectedPoints: [],
    isDragging: false,
    dragLine: { start: null, end: null },
    chartInstance: null,

    lastSavedOptions: null,  // 永久缓存：上一次保存并收起后的历史曲线
    currentOptions: null,    // 临时缓存：本次刚刚生成、尚未执行保存的曲线（最新窗口）
    isViewingHistory: false, // 状态位：标识当前面板是否处于“历史查看”模式

    // 1. 进入作图模式
    enterMode() {
        this.isDrawing = true;
        this.selectedPoints = [];
        this.dragLine = { start: null, end: null };
        document.getElementById('draw-toolbar').style.display = 'flex';
        document.getElementById('btn-enter-profile').style.display = 'none';
        document.getElementById('map-viewer').style.cursor = 'crosshair';
        this.resetDrawingData();
    },

    // 2. 彻底退出绘制模式（修复点：必须将实例设为 null）
    exitMode() {
        this.isDrawing = false;
        if (this.chartInstance) {
            this.chartInstance.dispose();
            this.chartInstance = null; // 关键：设为 null 以便下次重新 init
        }
        document.getElementById('draw-toolbar').style.display = 'none';
        document.getElementById('profile-mini-trigger').style.display = 'none';
        document.getElementById('btn-enter-profile').style.display = 'block';
        document.getElementById('map-viewer').style.cursor = 'grab';
        this.currentOptions = null;
        this.lastSavedOptions = null;
        this.resetDrawingData();
    },

    // 3. 确定生成：生成本次最新曲线
// 请替换 profileModule 中的 confirmDraw 函数
confirmDraw() {
    let startPos, endPos;
    // 1. 获取坐标逻辑
    if (this.selectedPoints.length >= 2) {
        const pStart = document.getElementById(this.selectedPoints[0]);
        const pEnd = document.getElementById(this.selectedPoints[this.selectedPoints.length - 1]);
        startPos = { x: parseFloat(pStart.style.left), y: parseFloat(pStart.style.top) };
        endPos = { x: parseFloat(pEnd.style.left), y: parseFloat(pEnd.style.top) };
    } else if (this.dragLine.start && this.dragLine.end) {
        startPos = this.dragLine.start; endPos = this.dragLine.end;
    } else {
        alert("请选择监测点或按住Ctrl划线以生成剖面");
        return;
    }

    // 2. 生成并更新本次“最新”数据缓存
    this.currentOptions = this.generateChartOptions(startPos, endPos);
    this.isViewingHistory = false; // 初始进入时显示最新曲线

    // 3. 显示图表工作台
    document.getElementById('profile-workbench').style.display = 'flex';

    // 4. 【关键逻辑修复】：只要存在历史记录，在绘制新曲线的同时，必须显示对比小方窗
    const miniTrigger = document.getElementById('profile-mini-trigger');
    if (this.lastSavedOptions) {
        miniTrigger.style.display = 'flex'; // 强制显示，以便用户随时切换回历史
    } else {
        miniTrigger.style.display = 'none';
    }

    this.updateWorkbenchUI();
},

    // 5. 核心拦截逻辑：处理工作台内“保存/隐藏”按钮点击
    hideWorkbench() {
        // 如果当前正在看历史记录，点击隐藏即“返回最新曲线展示窗口”
        if (this.isViewingHistory) {
            this.isViewingHistory = false;
            this.updateWorkbenchUI();
            return; // 拦截动作，不执行后续关闭逻辑
        }

        // 只有在显示“最新曲线”时点击，才执行保存并真正关闭窗口
        if (this.currentOptions) {
            this.lastSavedOptions = JSON.parse(JSON.stringify(this.currentOptions));
            this.currentOptions = null;
        }

        document.getElementById('profile-workbench').style.display = 'none';
        document.getElementById('profile-mini-trigger').style.display = 'flex';
        this.resetDrawingData(); // 清理地图连线
    },
restoreWorkbench() {
    // 逻辑：点击小窗切换到“历史查看模式”
    if (!this.lastSavedOptions) return;

    this.isViewingHistory = true;

    // 确保工作台是开启的
    document.getElementById('profile-workbench').style.display = 'flex';

    // 切换后，小窗依然保持显示（或者您希望切换后小窗变色提示，可在此处理）
    // 这里我们保持它显示，让用户可以再点“返回最新”
    this.updateWorkbenchUI();
},
    // 6. UI 更新中心：负责渲染图表、切换按钮文案和标签颜色
    updateWorkbenchUI() {
        const targetOptions = this.isViewingHistory ? this.lastSavedOptions : this.currentOptions;
        const saveBtn = document.querySelector('#profile-workbench button[onclick*="hideWorkbench"]');
        const tag = document.getElementById('profile-tag');

        if (!targetOptions) return;

        // 如果实例不存在或已被销毁，重新初始化
        if (!this.chartInstance) {
            this.chartInstance = echarts.init(document.getElementById('profile-chart'));
        }
        // 使用 notMerge=true 确保数据完全替换
        this.chartInstance.setOption(targetOptions, true);
        this.chartInstance.resize();

        // 根据模式切换状态引导
        if (this.isViewingHistory) {
            if (saveBtn) saveBtn.innerText = "返回最新曲线";
            if (tag) tag.innerText = "历史记录对比模式";
            tag.style.background = "#ffa500"; // 橙色标识历史
        } else {
            if (saveBtn) saveBtn.innerText = "保存并收起";
            if (tag) tag.innerText = "最新绘制曲线窗口";
            tag.style.background = "#71C446"; // 绿色标识当前
        }
    },

    // 数据生成逻辑（整合了你代码中的地质特征算法）
    generateChartOptions(start, end) {
        const distance = Math.sqrt(Math.pow(end.x - start.x, 2) + Math.pow(end.y - start.y, 2));
        const seed = (Math.abs(start.x + start.y - end.x - end.y) % 100) / 100;
        const terrainData = [], slidingData = [];
        const baseH = 1200 + (seed * 80);
        const slope = (end.y - start.y) / 5;

        for (let i = 0; i < 6; i++) {
            const ratio = i / 5;
            const h = baseH - (slope * ratio) + (Math.sin(ratio * Math.PI + seed * 10) * 20);
            terrainData.push(h.toFixed(1));
            const depth = 25 + (seed * 40) * Math.sin(ratio * Math.PI);
            slidingData.push((h - depth).toFixed(1));
        }

        return {
            title: { text: `剖面结构分析 (${Math.round(distance)}m)`, left: 'center', textStyle: { color: '#1c3d90', fontSize: 14 } },
            tooltip: { trigger: 'axis' },
            legend: { data: ['地表线', '预估滑动面'], bottom: 10 },
            grid: { top: 60, bottom: 80, left: 60, right: 40 },
            xAxis: { type: 'category', data: ['起', '20%', '40%', '60%', '80%', '终'], boundaryGap: false },
            yAxis: { type: 'value', name: '高程(m)', min: v => Math.floor(v.min / 10) * 10 - 20 },
            series: [
                { name: '地表线', data: terrainData, type: 'line', smooth: true, areaStyle: { color: 'rgba(133, 198, 241, 0.3)' }, lineStyle: { color: '#1c3d90', width: 3 } },
                { name: '预估滑动面', data: slidingData, type: 'line', smooth: true, lineStyle: { type: 'dashed', color: '#F57676', width: 2 } }
            ]
        };
    },

    // --- 其他交互辅助函数 ---
    closeWorkbench() {
        this.exitMode();
        document.getElementById('profile-workbench').style.display = 'none';
    },

    resetDrawingData() {
        this.selectedPoints = [];
        this.dragLine = { start: null, end: null };
        document.querySelectorAll('.point-obj').forEach(p => p.classList.remove('selected'));
        this.renderLines();
    },

    handlePointClick(id) {
        if (!this.isDrawing || this.dragLine.start) return;
        const idx = this.selectedPoints.indexOf(id);
        if (idx > -1) {
            this.selectedPoints.splice(idx, 1);
            document.getElementById(id).classList.remove('selected');
        } else {
            this.selectedPoints.push(id);
            document.getElementById(id).classList.add('selected');
        }
        this.renderLines();
    },

    handleMouseDown(e) {
        if (!this.isDrawing || !e.ctrlKey) return;
        const r = document.getElementById('map-canvas').getBoundingClientRect();
        this.isDragging = true;
        this.dragLine.start = { x: (e.clientX - r.left) / mapModule.scale, y: (e.clientY - r.top) / mapModule.scale };
        e.preventDefault();
    },

    handleMouseMove(e) {
        if (!this.isDrawing || !this.isDragging) return;
        const r = document.getElementById('map-canvas').getBoundingClientRect();
        this.dragLine.end = { x: (e.clientX - r.left) / mapModule.scale, y: (e.clientY - r.top) / mapModule.scale };
        this.renderLines();
    },

    handleMouseUp() { if (this.isDragging) this.isDragging = false; },

    renderLines() {
        const svg = document.getElementById('draw-svg');
        if(!svg) return;
        svg.innerHTML = '';
        if (this.selectedPoints.length >= 2) {
            let pathStr = "";
            this.selectedPoints.forEach((pid, i) => {
                const el = document.getElementById(pid);
                const px = parseFloat(el.style.left) + 16, py = parseFloat(el.style.top) + 16;
                pathStr += (i === 0 ? 'M' : 'L') + `${px} ${py}`;
            });
            const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
            path.setAttribute("d", pathStr);
            path.setAttribute("stroke", "rgba(113, 196, 70, 0.8)");
            path.setAttribute("stroke-width", "4");
            path.setAttribute("fill", "none");
            path.setAttribute("stroke-dasharray", "8,8");
            svg.appendChild(path);
        }
        if (this.dragLine.start && this.dragLine.end) {
            const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
            line.setAttribute("x1", this.dragLine.start.x); line.setAttribute("y1", this.dragLine.start.y);
            line.setAttribute("x2", this.dragLine.end.x); line.setAttribute("y2", this.dragLine.end.y);
            line.setAttribute("stroke", "#F57676"); line.setAttribute("stroke-width", "6");
            svg.appendChild(line);
        }
    },

    exportImage() {
        if (!this.chartInstance) return;
        const link = document.createElement('a');
        link.href = this.chartInstance.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#fff' });
        link.download = `剖面分析_${Date.now()}.png`;
        link.click();
    }
};

const mapModule = {
    scale: 0.6,
    pos: {
        x: -300,
        y: -200
    },
    tMultiplier: 1,
    isDetailMode: false,
    pMeta: {},
    selectedMapTypes: ['geology'],

    init() {
        const vp = document.getElementById('map-viewer'),
            cv = document.getElementById('map-canvas');
        const upd = () => cv.style.transform = `translate(${this.pos.x}px, ${this.pos.y}px) scale(${this.scale})`;
        vp.onwheel = (e) => {
            e.preventDefault();
            const ns = Math.min(Math.max(0.2, this.scale + (e.deltaY * -0.0012)), 3.5);
            const r = vp.getBoundingClientRect(),
                mx = e.clientX - r.left,
                my = e.clientY - r.top,
                ratio = ns / this.scale;
            this.pos.x = mx - (mx - this.pos.x) * ratio;
            this.pos.y = my - (my - this.pos.y) * ratio;
            this.scale = ns;
            upd();
        };
        let drg = false,
            sx, sy;
        vp.onmousedown = (e) => {
            if (profileModule.isDrawing && e.ctrlKey && e.button === 0) {
                profileModule.handleMouseDown(e);
                return;
            }
            if (e.button === 0 && (e.target === vp || e.target.id === 'map-canvas')) {
                drg = true;
                sx = e.clientX - this.pos.x;
                sy = e.clientY - this.pos.y;
                vp.style.cursor = 'grabbing';
            }
        };
        window.onmousemove = (e) => {
            if (profileModule.isDrawing && profileModule.isDragging) {
                profileModule.handleMouseMove(e);
                return;
            }
            if (drg) {
                this.pos.x = e.clientX - sx;
                this.pos.y = e.clientY - sy;
                upd();
            }
        };
        window.onmouseup = () => {
            if (profileModule.isDrawing && profileModule.isDragging) {
                profileModule.handleMouseUp();
            }
            drg = false;
            vp.style.cursor = profileModule.isDrawing ? 'crosshair' : 'grab';
        };
        this.spawnPoints();
        this.updateMapFilters();
        upd();
        window.addEventListener('click', (e) => {
            const dropdown = document.getElementById('map-view-dropdown');
            const btn = document.getElementById('map-view-btn');
            if (dropdown && !dropdown.contains(e.target) && e.target !== btn) {
                dropdown.style.display = 'none';
            }
        });
    },

// 修改 script.js 中的 mapModule.setTime 函数
/* --- 修改 script.js 中的 mapModule.setTime --- */
setTime(days, btn) {
    // 1. 样式处理：高亮当前点击的快捷按钮
    document.querySelectorAll('#time-engine-bar .freq-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');

    // 2. 时间计算：根据 days 计算起始与终止时刻
    const now = new Date();
    const start = new Date(now.getTime() - (days * 24 * 3600 * 1000));

    // 3. 回显至选择器：使用 timeUtils 格式化时间并填入输入框，但不作为逻辑触发源
    const sInp = document.getElementById('date-start');
    const eInp = document.getElementById('date-end');
    if (sInp && eInp) {
        // 使用脚本顶部定义的 timeUtils.formatISO 保持格式统一
        sInp.value = timeUtils.formatISO(start);
        eInp.value = timeUtils.formatISO(now);
    }

    // 4. 更新全局倍率并触发同步
    this.tMultiplier = days;

    // 刷新右下角矢量轨迹图
    if (typeof dashModule !== 'undefined') {
        const targetId = dashModule.currentChartId || (dashModule.getSortedGnssData()[0]?.id);
        if (targetId) dashModule.initSpeedChart(targetId);
    }

    this.triggerFlash();
},

/* --- 修改 mapModule.applyCustomTime：加入图表刷新指令 --- */
/* --- 修改 script.js 中的 mapModule.applyCustomTime --- */
applyCustomTime() {
    const sInp = document.getElementById('date-start');
    const eInp = document.getElementById('date-end');
    if (!sInp.value || !eInp.value) {
        alert("请选择完整的起始与终止时间");
        return;
    }

    const start = new Date(sInp.value);
    const end = new Date(eInp.value);
    const now = new Date();

    // 校验逻辑
    if (start > now || end > now) {
        alert("所选时间不得晚于当前时刻");
        return;
    }
    if (start >= end) {
        alert("起始时间必须早于终止时间");
        return;
    }

    // 1. 样式互斥：移除所有快捷按钮的激活状态
    document.querySelectorAll('#time-engine-bar .freq-btn').forEach(b => b.classList.remove('active'));

    // 2. 更新全局倍率 (基于天数)
    this.tMultiplier = (end - start) / (24 * 3600000);

    // 3. 【核心同步】：刷新右下角矢量轨迹图
    if (typeof dashModule !== 'undefined') {
        const targetId = dashModule.currentChartId || (dashModule.getSortedGnssData()[0]?.id);
        if (targetId) dashModule.initSpeedChart(targetId);
    }

    this.triggerFlash();
},

    toggleViewDropdown(e) {
        e.stopPropagation();
        const el = document.getElementById('map-view-dropdown');
        const isShow = el.style.display === 'block';
        document.querySelectorAll('.custom-dropdown-content').forEach(d => d.style.display = 'none');
        el.style.display = isShow ? 'none' : 'block';
        if (!isShow) this.renderViewDropdown();
    },

renderViewDropdown() {
    const options = [
        { id: 'geology', label: '地质模型' },
        { id: 'dtm', label: 'DTM面' },
        { id: 'uav', label: '无人机地图' }
    ];
    const container = document.getElementById('map-view-dropdown');
    if (!container) return;

    // 判断是否所有项都已选中
    const isAllChecked = options.every(opt => this.selectedMapTypes.includes(opt.id));

    // 1. 先生成“全部选择”项（置于最上方）
    let html = `
        <div class="custom-dropdown-item" onclick="if(event.target.tagName !== 'INPUT') this.querySelector('input').click(); event.stopPropagation();">
            <input type="checkbox" value="all" ${isAllChecked ? 'checked' : ''}
                   onchange="mapModule.handleViewTypeChange(this); event.stopPropagation();">
            <span class="all-select-text">全部选择</span>
        </div>
        <hr style="margin: 4px 8px; border: 0; border-top: 1px solid #f0f0f0;">
    `;

    // 2. 生成具体模型选项
    html += options.map(opt => `
        <div class="custom-dropdown-item" onclick="if(event.target.tagName !== 'INPUT') this.querySelector('input').click(); event.stopPropagation();">
            <input type="checkbox" value="${opt.id}" ${this.selectedMapTypes.includes(opt.id) ? 'checked' : ''}
                   onchange="mapModule.handleViewTypeChange(this); event.stopPropagation();">
            <span>${opt.label}</span>
        </div>
    `).join('');

    container.innerHTML = html;
},

handleViewTypeChange(cb) {
    const allOptions = ['geology', 'dtm', 'uav'];

    if (cb.value === 'all') {
        // 全选逻辑
        if (cb.checked) {
            this.selectedMapTypes = [...allOptions];
        } else {
            this.selectedMapTypes = [];
        }
    } else {
        // 单选逻辑
        if (cb.checked) {
            if (!this.selectedMapTypes.includes(cb.value)) this.selectedMapTypes.push(cb.value);
        } else {
            this.selectedMapTypes = this.selectedMapTypes.filter(t => t !== cb.value);
        }
    }

    this.updateMapFilters();
    this.renderViewDropdown(); // 重新渲染以同步全选框状态
},

    updateMapFilters() {
        this.triggerFlash();
        const canvas = document.getElementById('map-canvas');
        const labelEl = document.getElementById('map-view-label');
        const labels = { geology: '地质模型', dtm: 'DTM面', uav: '无人机地图' };
        if (this.selectedMapTypes.length === 0) {
            labelEl.innerText = "请选择模型";
        } else {
            const firstLabel = labels[this.selectedMapTypes[0]];
            labelEl.innerText = firstLabel + (this.selectedMapTypes.length > 1 ? "..." : "");
        }
        let combinedFilter = "";
        if (this.selectedMapTypes.includes('uav')) combinedFilter += 'saturate(1.5) contrast(1.2) ';
        canvas.style.filter = combinedFilter.trim() || 'none';
    },

    triggerFlash() {
        const section = document.getElementById('main-map-section');
        if (!section) return;
        section.classList.remove('section-flash-active');
        void section.offsetWidth;
        section.classList.add('section-flash-active');
    },


// 替换 script.js 中的 mapModule.spawnPoints 函数
/* --- 修改 script.js 中的 mapModule.spawnPoints --- */
spawnPoints() {
    const cv = document.getElementById('map-canvas');
    const container = document.getElementById('map-points-layer') || cv;
    if (!container) return;

    this.pMeta = {};
const regions = ['北帮', '南帮', '东帮', '西帮', '中央区'];
    const icons = { 'GNSS': '📍', 'SURFACE': '📐' };
    const surfaceSubTypes = ['裂缝写实', '出水点写实', '地质构造', '岩层分界面', '底鼓'];
const typeColors = {
        '裂缝写实': '#eb2f96',
        '出水点写实': '#1890ff',
        '地质构造': '#fa8c16',
        '岩层分界面': '#71C446',
        '底鼓': '#722ed1'  // 底鼓专属紫色
    };

    // 定义各区域的坐标范围 [minX, minY, width, height]
    const regionBounds = {
        '北帮': [800, 150, 1400, 300],
        '南帮': [800, 1800, 1400, 300],
        '西帮': [200, 600, 400, 1000],
        '东帮': [2400, 600, 400, 1000],
        '中央区': [1000, 800, 1000, 600]
    };

let counters = { '裂缝写实': 1, '出水点写实': 1, '地质构造': 1, '岩层分界面': 1, '底鼓': 1 };
    let gnssCounter = 1;

    for (let i = 0; i < 150; i++) {
        const regName = regions[i % 5];
        const bounds = regionBounds[regName];
        const posX = bounds[0] + Math.random() * bounds[2];
        const posY = bounds[1] + Math.random() * bounds[3];

        let type = 'GNSS';
        let deviceId = '';
        let pointColor = '#85C6F1';

        if (i % 8 === 0) {
            type = 'SURFACE';
            // 逻辑修改：按顺序分配 5 种类型
            const subType = surfaceSubTypes[(i / 8) % 5];
            deviceId = `${subType}${counters[subType]++}`;
            pointColor = typeColors[subType]; // 使用定义的专属颜色
        } else {
            type = 'GNSS';
            deviceId = `GNSS-${regName}-${gnssCounter++}`;
        }

        const id = 'pt-' + i;
        const isOnline = Math.random() > 0.1;
        const alarmIdx = isOnline ? (Math.random() > 0.85 ? Math.floor(Math.random() * 4) : 4) : 4;

        this.pMeta[id] = { id, type, deviceId, region: regName, isOnline, alarmIdx, pointColor };

        const p = document.createElement('div');
        p.id = id;
        p.className = `point-obj type-${type} alarm-${alarmIdx} ${isOnline ? '' : 'offline'}`;
        p.style.left = posX + 'px';
        p.style.top = posY + 'px';

        const colors = ['#F57676', '#FFA500', '#fadb14', '#66B1FF', '#71C446'];
        const bgColor = (type === 'SURFACE') ? pointColor : (isOnline ? colors[alarmIdx] : '#999');
        p.style.backgroundColor = bgColor;

        p.innerHTML = `
            <div class="point-bubble" style="border-color:${bgColor}"><span>${icons[type]}</span></div>
            <div class="point-id">${deviceId}</div>
        `;

        // 绑定交互
        p.onclick = (e) => {
            e.stopPropagation();
            if (profileModule.isDrawing) {
                profileModule.handlePointClick(id);
            } else if (isOnline) {
                dashModule.focusWithRange(id);
            }
        };

        p.onmouseenter = (e) => {
            const tt = document.getElementById('map-tooltip');
            if (tt) {
                tt.style.display = 'block';
                tt.innerHTML = `
                    <div style="width: 220px;">
                        <b style="color:#85C6F1;">[${regName}] ${deviceId}</b>
                        <hr style='margin:5px 0; opacity:0.2'>
                        ${this.getTechData(type, id)}
                    </div>`;
                tt.style.left = e.clientX + 15 + 'px';
                tt.style.top = e.clientY + 15 + 'px';
            }
        };
        p.onmouseleave = () => {
            const tt = document.getElementById('map-tooltip');
            if(tt) tt.style.display = 'none';
        };

        container.appendChild(p);
    }
},

    focus(type) {
        const vp = document.getElementById('map-viewer'), cv = document.getElementById('map-canvas');
        const pts = Array.from(document.querySelectorAll(`.type-${type}`)).filter(p => p.style.display !== 'none');
        if (!pts.length) return;
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        pts.forEach(p => {
            const x = parseFloat(p.style.left), y = parseFloat(p.style.top);
            minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        });
        const padding = 150;
        const groupW = (maxX - minX) || 100, groupH = (maxY - minY) || 100;
        const scaleX = (vp.clientWidth * 0.8) / (groupW + padding), scaleY = (vp.clientHeight * 0.8) / (groupH + padding);
        this.scale = Math.min(scaleX, scaleY, 1.0); this.scale = Math.max(this.scale, 0.2);
        const centerX = minX + (maxX - minX) / 2; const centerY = minY + (maxY - minY) / 2;
        this.pos.x = (vp.clientWidth / 2) - (centerX * this.scale); this.pos.y = (vp.clientHeight / 2) - (centerY * this.scale);
        cv.style.transform = `translate(${this.pos.x}px, ${this.pos.y}px) scale(${this.scale})`;
    },

    toggleDrawer() { document.getElementById('device-drawer').classList.toggle('active'); },

/* --- 彻底替换 script.js 中的 mapModule.getTechData --- */
getTechData(type, id) {
    const meta = this.pMeta[id];
    const multiplier = this.tMultiplier || 1;
    const seed = parseInt(id.replace('pt-', '')) || 0;
    const baseVal = [10.5, 7.2, 5.1, 3.5, 0.5][meta.alarmIdx] || 0.5;

// 修改点：将字号参数从 24 减小到 14，文字内容也更精简
    const placeholderIcon = `https://placehold.jp/14/1c3d90/ffffff/200x110.png?text=现场实时监测画面预览`;

    // 基础 HTML 结构
    let html = `
        <div style="margin-bottom: 10px; border-radius: 4px; overflow: hidden; border: 1px solid rgba(255,255,255,0.15); background:rgba(0,0,0,0.2);">
            <img src="${placeholderIcon}" style="width: 100%; height: 110px; display: block; object-fit: contain;" alt="监测画面">
            <div style="background: rgba(0,0,0,0.6); font-size: 10px; padding: 2px 6px; color: #85C6F1; text-align:right;">📡 实时回传影像</div>
        </div>
    `;    // 分类逻辑判定
    const name = meta.deviceId;

    if (name.includes('裂缝写实')) {
        const len = (baseVal * multiplier * 0.1).toFixed(2);
        const wid = (baseVal * 0.6 * 0.1).toFixed(2);
        html += `
            <div style="line-height: 1.8;">
                <span style="color: #999;">裂缝长度：</span><b style="color: #71C446;">${len} mm</b><br>
                <span style="color: #999;">裂缝宽度：</span><b style="color: #71C446;">${wid} mm</b><br>
                <span style="color: #999;">张开速率：</span><span style="color: #fa8c16;">${(baseVal/8).toFixed(2)} mm/d</span>
            </div>`;
    }
    else if (name.includes('出水点写实')) {
        const flow = (baseVal * 2.5).toFixed(1);
        html += `
            <div style="line-height: 1.8;">
                <span style="color: #999;">出水流量：</span><b style="color: #66B1FF;">${flow} L/min</b><br>
                <span style="color: #999;">水体温度：</span><span style="color: #fff;">${(12 + seed%5).toFixed(1)} ℃</span><br>
                <span style="color: #999;">浑浊程度：</span><span style="color: #71C446;">较清澈</span>
            </div>`;
    }
    else if (name.includes('地质构造')) {
        const strike = (seed % 360);
        html += `
            <div style="line-height: 1.8;">
                <span style="color: #999;">构造类型：</span><b style="color: #fa8c16;">断层/褶皱</b><br>
                <span style="color: #999;">走向方位：</span><span style="color: #fff;">${strike}°</span><br>
                <span style="color: #999;">倾向倾角：</span><span style="color: #fff;">∠${(25 + seed%40)}°</span>
            </div>`;
    }
    else if (name.includes('岩层分界面')) {
        html += `
            <div style="line-height: 1.8;">
                <span style="color: #999;">岩性接触：</span><b style="color: #8B87BC;">砂岩 / 泥岩</b><br>
                <span style="color: #999;">界面走向：</span><span style="color: #fff;">NE ${(10 + seed%20)}°</span><br>
                <span style="color: #999;">接触性质：</span><span style="color: #71C446;">整合接触</span>
            </div>`;
    }
    else if (name.includes('底鼓')) {
        const heaveVal = (baseVal * 5.2).toFixed(1);
        html += `
            <div style="line-height: 1.8;">
                <div style="color: #999; font-size:11px;">监测指标：<span style="color:#722ed1;">巷道底板稳定性</span></div>
                <span style="color: #999;">底板隆起：</span><b style="color: #722ed1;">${heaveVal} mm</b><br>
                <span style="color: #999;">两帮挤压：</span><span style="color: #fff;">${(baseVal * 3).toFixed(1)} mm</span><br>
                <span style="color: #999;">支护压力：</span><span style="color: #fff;">${(15 + seed % 10).toFixed(1)} MPa</span>
            </div>`;
    }
    else {
        // 默认 GNSS 样式
        html += `
            <div style="line-height: 1.8;">
                <span style="color: #999;">当前标高：</span><b style="color: #85C6F1;">${(1200 + Math.sin(seed)*50).toFixed(2)} m</b><br>
                <span style="color: #999;">累计位移：</span><span style="color: #fff;">${(baseVal * 15).toFixed(1)} mm</span>
            </div>`;
    }
    return html;
}
};

const dashModule = {
    currentPage: 1,
    pageSize: 5,
    thresholds: {
        0: 8.0,
        1: 5.0,
        2: 4.0,
        3: 3.0,
        4: "--"
    },
    colors: ['#F57676', '#FFA500', '#E6A23C', '#66B1FF', '#71C446'],
    currentChartId: null,

    init() {
        this.initOnlineChart();
        this.initAlarmChart();
        this.renderWarningTable();
        const allData = this.getSortedGnssData();
        if (allData.length > 0) {
            this.initSpeedChart(allData[0].id);
        } else {
            this.initSpeedChart();
        }
    },

/* =========================================================
   离线弹窗逻辑：包含自动补全空行与整页翻页
   ========================================================= */


// 1. 分页状态变量 (确保放置在 dashModule 对象内部)
offlineData: [],
offlineCurrentPage: 1,
offlinePageSize: 5,

// 2. 弹出离线窗口入口：负责初始化数据、触发过滤联动及开启渲染
/* --- 修改 dashModule.showOfflineModal --- */
/* --- 修改后的 dashModule.showOfflineModal --- */
showOfflineModal(data) {
    const modal = document.getElementById('offline-modal');
    const mapSection = document.getElementById('main-map-section');
    if (!modal) return;

    // 1. 修改弹窗标题
    const headerTitle = modal.querySelector('.modal-header h3');
    if (headerTitle) headerTitle.innerHTML = "🚫 裂缝未处理记录";

    // 2. 强制同步表头：序号、区域、编号、标高、长度、宽度
    const thead = modal.querySelector('.dash-table thead tr');
    if (thead) {
        thead.innerHTML = `
            <th width="60" style="text-align: center;">序号</th>
            <th style="text-align: center;">区域</th>
            <th style="text-align: center;">编号</th>
            <th style="text-align: center;">标高</th>
            <th style="text-align: center;">长度</th>
            <th style="text-align: center;">宽度</th>
        `;
    }

    this.offlineData = data;
    this.offlineCurrentPage = 1;
    mapSection.appendChild(modal);
    modal.style.display = 'flex';

    // 3. 地图联动
    if (data.length > 0) {
        mapFilterModule.selectedPoints = [data[0].id];
        mapFilterModule.selectedRegions = [data[0].region];
        mapFilterModule.syncUI();
        setTimeout(() => mapModule.focus('SURFACE'), 100);
    }

    this.renderOfflineTable();
},

// 替换 script.js 中的 dashModule.renderOfflineTable 函数
/* --- 修改后的 dashModule.renderOfflineTable --- */
/* --- 彻底替换 dashModule.renderOfflineTable --- */
renderOfflineTable() {
    const body = document.getElementById('offline-table-body');
    if (!body) return;

    // 获取当前点位的最新数据（与右侧预警记录逻辑保持一致）
    const allWarningData = this.getSortedGnssData();
    const pageData = this.offlineData.map(point => {
        // 从统一数据源中查找该点位对应的数值
        return allWarningData.find(d => d.deviceId === point.deviceId) || {
            region: point.region,
            deviceId: point.deviceId,
            elevation: '1150.0',
            value: '0.00',
            threshold: '--'
        };
    });

    const total = pageData.length;

    // 渲染行内容：严格对应 标高、长度、宽度
    let html = pageData.map((n, i) => {
        return `
            <tr>
                <td style="text-align: center;"><span style="color:#999;">#01</span></td>
                <td style="text-align: center;"><b>${n.region}</b></td>
                <td style="text-align: center;">
                    <span class="status-tag-offline" style="background:#fff1f0; color:#f5222d; border-color:#ffa39e; padding: 2px 8px; border-radius:4px;">
                        ${n.deviceId}
                    </span>
                </td>
                <td style="text-align: center; font-weight:bold; color:#1c3d90">${n.elevation}m</td>
                <td style="text-align: center; font-weight:bold; color:#f5222d">${n.value}</td>
                <td style="text-align: center; color:#666; font-weight:bold;">${n.threshold}</td>
            </tr>
        `;
    }).join('');

    // 填充空白行（共计5行高度，保持布局美观）
    for (let i = 0; i < 4; i++) {
        html += `<tr style="height:53px"><td colspan="6" style="border:none;">&nbsp;</td></tr>`;
    }

    body.innerHTML = html;

    // 更新底部统计：共1条记录
    const info = document.getElementById('offline-pager-info');
    if (info) info.innerHTML = `共 <b>${total}</b> 条记录`;

    // 隐藏翻页
    const ctrl = document.getElementById('offline-pager-ctrl');
    if (ctrl) ctrl.innerHTML = '';
},


/* --- 找到 dashModule 内的 closeOfflineModal 函数并整体替换 --- */
closeOfflineModal() {
    // 1. 关闭弹窗显示
    document.getElementById('offline-modal').style.display = 'none';

    // 2. 恢复初始筛选逻辑（模拟页面默认加载状态）
    // 默认：全选所有区域
    mapFilterModule.selectedRegions = ['全部', '北帮', '南帮', '东帮', '西帮', '中央区'];

    // 默认：获取并选中所有的地质写实（SURFACE）点位 ID
    const allSurfaceIds = Object.keys(mapModule.pMeta).filter(id => mapModule.pMeta[id].type === 'SURFACE');
    mapFilterModule.selectedPoints = [...allSurfaceIds];

    // 默认：只开启 SURFACE 类型显示，确保其他类型（如 GNSS、雷达等）关闭
    mapFilterModule.activeTypes.clear();
    mapFilterModule.activeTypes.add('SURFACE');

    // 3. 恢复工具栏交互状态（解除变灰和禁用）
    const regBtn = document.getElementById('map-region-btn');
    const pointInp = document.getElementById('map-point-input');
    [regBtn, pointInp].forEach(el => {
        if(el) {
            el.disabled = false;
            el.style.opacity = '1';
            el.style.cursor = 'pointer';
            el.style.backgroundColor = '#ffffff';
            el.style.color = '#333';
        }
    });


    // 4. 恢复默认时间范围（前一天 0 点到当前时刻）
    const defaultTimeBtn = document.querySelector('#time-engine-bar .freq-btn');
    if (defaultTimeBtn && typeof mapModule !== 'undefined') {
        mapModule.setTime(1, defaultTimeBtn);
    }

    // 5. 视图重置：取消局部聚焦模式，回到地质点位的全局视野
setTimeout(() => {
        mapModule.isDetailMode = false;
        mapModule.focus('SURFACE');
    }, 100);
    // 6. 核心同步：刷新地图显示并更新输入框文字标签
    mapFilterModule.syncUI();
},

// 在 script.js 中找到 dashModule.getSortedGnssData 并替换
/* --- 找到 dashModule.getSortedGnssData 并整体替换 --- */
getSortedGnssData() {
    let historyRecords = [];
    // 仅筛选裂缝写实点位
    const crackPoints = Object.keys(mapModule.pMeta).filter(id => {
        const meta = mapModule.pMeta[id];
        return meta && meta.type === 'SURFACE' && meta.deviceId.startsWith('裂缝写实');
    });

    crackPoints.forEach(id => {
        const meta = mapModule.pMeta[id];
        // 为每个裂缝点生成 3 条模拟历史记录
        for (let i = 0; i < 3; i++) {
            const multiplier = mapModule.tMultiplier || 1;
            const baseVal = [10.5, 7.2, 5.1, 3.5, 0.5][meta.alarmIdx] || 0.5;

            historyRecords.push({
                id: id, // 关联地图点位 ID
                deviceId: meta.deviceId,
                pointColor: meta.pointColor, // 使用固定颜色
                region: meta.region,
                elevation: (1200 + Math.sin(i) * 50).toFixed(1),
                value: (baseVal * multiplier * (0.8 + i * 0.2) * 0.1).toFixed(2),
                threshold: (baseVal * 0.6 * multiplier * (0.8 + i * 0.2) * 0.1).toFixed(2)
            });
        }
    });
    // 按点位和数值降序模拟历史感
    return historyRecords.sort((a, b) => a.deviceId.localeCompare(b.deviceId) || b.value - a.value);
},

/* --- 修改 dashModule.initSpeedChart：适配 m 刻度并确保显示完整 --- */
/* --- 深度优化版：初始时刻对齐原点 & 标题右对齐 --- */
initSpeedChart(targetId) {
    this.currentChartId = targetId || this.currentChartId;
    const chartEl = document.getElementById('chart-evolution');
    if (!chartEl) return;

    let chart = echarts.getInstanceByDom(chartEl) || echarts.init(chartEl);

    // 1. 获取全局时间上下文
    const sInp = document.getElementById('date-start');
    const eInp = document.getElementById('date-end');
    const startTime = (sInp && sInp.value) ? new Date(sInp.value) : new Date(Date.now() - 24 * 3600000);
    const endTime = (eInp && eInp.value) ? new Date(eInp.value) : new Date();
    const spanMs = endTime.getTime() - startTime.getTime();
    const spanDays = spanMs / (24 * 3600000);

    // 2. 时间格式化工具
    const getTimeLabel = (date, days) => {
        const m = (date.getMonth() + 1).toString().padStart(2, '0');
        const d = date.getDate().toString().padStart(2, '0');
        const hh = date.getHours().toString().padStart(2, '0');
        const mm = date.getMinutes().toString().padStart(2, '0');
        if (days > 365) return `${date.getFullYear()}年`;
        if (days > 30) return `${m}月`;
        return `${hh}:${mm}`;
    };

    // 3. 构造数据点
    const meta = this.currentChartId ? mapModule.pMeta[this.currentChartId] : { deviceId: '全域', region: '矿区' };
    const crackPoints = [];
    for (let i = 0; i < 10; i++) {
        const nodeTime = new Date(startTime.getTime() + (spanMs * (i / 9)));
        crackPoints.push({
            name: `裂缝-${meta.deviceId}-${i+1}`,
            region: meta.region,
            length: (Math.random() * 2 + 0.5).toFixed(2),
            width: (Math.random() * 50 + 10).toFixed(1),
            timeStr: nodeTime.toLocaleString(),
            timeLabel: getTimeLabel(nodeTime, spanDays),
            value: [(20 + Math.random() * 60).toFixed(2), (20 + Math.random() * 60).toFixed(2)]
        });
    }

    // 4. ECharts 配置
    const option = {
        baseOption: {
            timeline: {
                axisType: 'category',
                autoPlay: true,
                playInterval: 2000,
                data: crackPoints.map(p => p.timeLabel),
                // 关键点：left值与grid.left保持一致（10%），确保初始点对齐原点
                left: '10%',
                right: '10%',
                bottom: '0%',
                height: 40,
                label: { fontSize: 9, color: '#999' },
                checkpointStyle: { color: '#1c3d90', symbolSize: 8 },
                controlStyle: {
                    show: true,
                    showPrevBtn: false,
                    showNextBtn: false,
                    itemSize: 16,
                    color: '#1c3d90',
                    borderColor: '#1c3d90'
                }
            },
            title: {
                text: `${meta.deviceId}`, // 简化标题
                left: 'right', // 靠右排布
                top: '0',
                padding: [0, 40, 0, 0], // 增加右侧内边距，防止贴边
                textStyle: { fontSize: 12, color: '#1c3d90', fontWeight: 'bold' }
            },
            tooltip: {
                trigger: 'item',
                formatter: (params) => {
                    const d = params.data;
                    return `<div style="font-weight:bold; color:#1c3d90;">${d.name}</div>
                            区域：${d.region}<br/>长度：${d.length} m<br/>宽度：${d.width} mm<br/>时间：${d.timeStr}`;
                }
            },
            // 关键点：与timeline.left保持一致（10%）
            grid: { top: '15%', bottom: '22%', left: '10%', right: '10%' },
            xAxis: {
                name: 'x', min: 0, max: 100,
                axisLine: { show: true, lineStyle: { color: '#333' } },
                splitLine: { show: false }, axisTick: { show: false }, axisLabel: { show: false }
            },
            yAxis: {
                name: 'y', min: 0, max: 100,
                axisLine: { show: true, lineStyle: { color: '#333' } },
                splitLine: { show: false }, axisTick: { show: false }, axisLabel: { show: false }
            },
            series: [{
                type: 'scatter',
                symbolSize: 12,
                itemStyle: { color: '#ff4d4f', shadowBlur: 5, shadowColor: 'rgba(0,0,0,0.2)' }
            }]
        },
        options: crackPoints.map((p, index) => ({
            series: [{
                data: crackPoints.slice(0, index + 1)
            }]
        }))
    };

    chart.setOption(option, true);
},

renderWarningTable() {
const allData = this.getSortedGnssData();
const totalPages = Math.ceil(allData.length / this.pageSize) || 1;
const startIndex = (this.currentPage - 1) * this.pageSize;
const pageData = allData.slice(startIndex, startIndex + this.pageSize);
const container = document.getElementById('warning-list');
    container.innerHTML = pageData.map((item, i) => {
        const idx = (this.currentPage - 1) * this.pageSize + i + 1;
        return `
            <tr onclick="dashModule.focusWithRange('${item.id}')" style="cursor:pointer">
                <td>${idx}</td>
                <td>${item.region}</td>
                <td style="color:${item.pointColor}; font-weight:bold;">${item.deviceId}</td>
                <td>${item.elevation}</td>
                <td>${item.value}</td>
                <td>${item.threshold}</td>
            </tr>
        `;
    }).join('');

    // 还原翻页按钮
            document.getElementById('table-pagination').innerHTML = `
                <button class="pager-btn ${this.currentPage === 1 ? 'disabled' : ''}"
                        onclick="if(${this.currentPage}>1)dashModule.changePage(${this.currentPage - 1})"> < </button>
                <span style="font-weight:bold; min-width:30px; text-align:center; color:#000;">${this.currentPage} / ${totalPages}</span>
                <button class="pager-btn ${this.currentPage === totalPages ? 'disabled' : ''}"
                        onclick="if(${this.currentPage}<${totalPages})dashModule.changePage(${this.currentPage + 1})"> > </button>
            `;
                        },

focusWithRange(targetId) {
    const targetEl = document.getElementById(targetId);
    if (!targetEl) return;
    const tx = parseFloat(targetEl.style.left),
        ty = parseFloat(targetEl.style.top);

    mapModule.isDetailMode = true;
    mapModule.tMultiplier = 1;

    // 自动切换频率按钮样式
    document.querySelectorAll('.freq-btn').forEach(b => b.classList.remove('active'));
    const oneDayBtn = document.querySelector('.freq-btn');
    if (oneDayBtn) oneDayBtn.classList.add('active');

    const resetBtn = document.getElementById('reset-gnss-btn');
    if (resetBtn) resetBtn.style.display = 'flex';

    // 更新下方的速度曲线图
    this.initSpeedChart(targetId);

    let maxDiffX = 100,
        maxDiffY = 100;

    document.querySelectorAll('.point-obj').forEach(p => {
        const meta = mapModule.pMeta[p.id];
        if (meta && meta.type === 'SURFACE') {
            const px = parseFloat(p.style.left),
                py = parseFloat(p.style.top),
                dist = Math.sqrt((px - tx) ** 2 + (py - ty) ** 2);

            // 移除所有点原有的动画类
            p.classList.remove('breathe', 'point-glow-active', 'point-focus-center');

            // 判定范围：仅显示目标点及周围点
            if (p.id === targetId || dist <= 1200) {
                p.style.display = 'block';
                p.style.color = p.style.backgroundColor;

                maxDiffX = Math.max(maxDiffX, Math.abs(px - tx));
                maxDiffY = Math.max(maxDiffY, Math.abs(py - ty));

                // 【核心修改点】仅对选中的目标点添加发光呼吸效果
                if (p.id === targetId) {
                    p.classList.add('point-focus-center');
                } else {
                    // 周围监测点显示，但不添加任何发光动画类
                }
            } else {
                p.style.display = 'none';
            }
        } else {
            p.style.display = 'none';
        }
    });

    // 自动缩放并移动视口
    const vp = document.getElementById('map-viewer'),
        cv = document.getElementById('map-canvas');
    const padding = 200;
    const scaleX = (vp.clientWidth / 2) / (maxDiffX + padding),
        scaleY = (vp.clientHeight / 2) / (maxDiffY + padding);
    mapModule.scale = Math.min(scaleX, scaleY, 1.0);
    mapModule.pos.x = (vp.clientWidth / 2) - (tx * mapModule.scale);
    mapModule.pos.y = (vp.clientHeight / 2) - (ty * mapModule.scale);
    cv.style.transform = `translate(${mapModule.pos.x}px, ${mapModule.pos.y}px) scale(${mapModule.scale})`;
},

                    changePage(p) {
                        this.currentPage = p;
                        this.renderWarningTable();
                    },

/* --- 修改 dashModule.initOnlineChart --- */
/* --- 修改 dashModule.initOnlineChart --- */
initOnlineChart() {
    const chartEl = document.getElementById('chart-on');
    if (!chartEl) return;

    // 强制修改面板标题
    const panelTitle = chartEl.previousElementSibling;
    if (panelTitle) panelTitle.innerText = "裂缝处理状态";

    const chart = echarts.init(chartEl);
    chart.setOption({
        title: {
            text: '2',
            subtext: '总记录数',
            left: 'center',
            top: '35%',
            textStyle: { fontSize: 18, color: '#1c3d90', fontWeight: 'bold' },
            subtextStyle: { fontSize: 10, color: '#999', verticalAlign: 'top' }
        },
        legend: {
            bottom: '2',
            icon: 'circle',
            itemWidth: 8,
            textStyle: { fontSize: 9 },
            selectedMode: false,
            formatter: (name) => {
                return (name === '已处理') ? `已处理  1` : `未处理  1`;
            }
        },
        series: [{
            type: 'pie',
            radius: ['45%', '65%'],
            center: ['50%', '45%'],
            label: { show: false },
            data: [
                { value: 1, name: '已处理', itemStyle: { color: '#71C446' } },
                { value: 1, name: '未处理', itemStyle: { color: '#999' } }
            ]
        }]
    });

    // 点击事件
    chart.off('click'); // 移除旧监听，防止重复触发
    chart.on('click', params => {
        if (params.name === '未处理') {
            const targetPoint = Object.values(mapModule.pMeta).find(n => n.deviceId === '裂缝写实1');
            if (targetPoint) {
                this.showOfflineModal([targetPoint]);
            }
        }
    });
},

/* --- 彻底修改 dashModule.initAlarmChart 实现分类统计与联动 --- */
initAlarmChart() {
    // 1. 获取所有地质写实类型的监测点数据
    const surfaceNodes = Object.values(mapModule.pMeta).filter(n => n.type === 'SURFACE');

const categories = ['裂缝写实', '出水点写实', '地质构造', '岩层分界面', '底鼓'];
    const colors = ['#eb2f96', '#1890ff', '#fa8c16', '#71C446', '#722ed1'];
    const counts = [0, 0, 0, 0, 0];

    // 3. 按照设备编号前缀进行分类统计
    surfaceNodes.forEach(n => {
        categories.forEach((cat, idx) => {
            if (n.deviceId.startsWith(cat)) {
                counts[idx]++;
            }
        });
    });

    const chartEl = document.getElementById('chart-al');
    if (!chartEl) return;

    // 4. 修改看板标题文字
    const panelTitle = chartEl.previousElementSibling;
    if (panelTitle) panelTitle.innerText = "地质写实类型";

    const chart = echarts.init(chartEl);
    const total = counts.reduce((a, b) => a + b, 0);

    // 5. 配置环形图
    chart.setOption({
        title: {
            text: total,
            subtext: '总点位数',
            left: 'center',
            top: '35%',
            textStyle: { fontSize: 18, color: '#1c3d90', fontWeight: 'bold' },
            subtextStyle: { fontSize: 10, color: '#999', verticalAlign: 'top' }
        },
        tooltip: { show: false },
        legend: {
            left: 'center', // 确保图例整体居中
            orient: 'horizontal',
            bottom: '0',
            icon: 'circle',
            itemWidth: 8,
            textStyle: { fontSize: 8 },
            selectedMode: false,
            formatter: (name) => {
                const idx = categories.indexOf(name);
                return `${name}  ${counts[idx]}`;
            }
        },
        series: [{
            type: 'pie',
            radius: ['45%', '60%'],
            center: ['50%','45%'],
            label: { show: false },
            data: categories.map((name, i) => ({
                value: counts[i],
                name: name,
                itemStyle: { color: colors[i] }
            }))
        }]
    });

    // 6. 迁移并改写联动动效逻辑
    chart.off('click'); // 移除旧监听防止冲突
    chart.on('click', params => {
        const targetCategory = params.name; // 点击的分类名称，如“出水点写实”

        mapModule.isDetailMode = true;
        mapModule.tMultiplier = 1;

        // 同步 UI 状态：重置时间频率按钮和显示关闭按钮
        document.querySelectorAll('.freq-btn').forEach(b => b.classList.remove('active'));
        const oneDayBtn = document.querySelector('.freq-btn');
        if (oneDayBtn) oneDayBtn.classList.add('active');

        const resetBtn = document.getElementById('reset-gnss-btn');
        if (resetBtn) resetBtn.style.display = 'flex';

        // 核心过滤：根据点击的分类前缀显示/隐藏地图点位
        document.querySelectorAll('.point-obj').forEach(p => {
            const meta = mapModule.pMeta[p.id];

            // 判定条件：必须是 SURFACE 类型且编号以点击的分类开头
            const isMatch = (meta && meta.type === 'SURFACE') && meta.deviceId.startsWith(targetCategory);

            p.classList.remove('breathe', 'point-glow-active', 'point-focus-center');

            if (isMatch) {
                p.style.display = 'block';
                p.style.color = p.style.backgroundColor;

                // 仅对该分类中处于“一级告警”的点保留呼吸动效
                if (meta.isOnline && meta.alarmIdx === 0) {
                    p.classList.add('breathe', 'point-glow-active');
                }
            } else {
                p.style.display = 'none';
            }
        });

        // 执行地图自动聚焦到选中的分类点位集群
        setTimeout(() => {
            mapModule.focus('SURFACE');
        }, 100);
    });
},

/* --- dashModule 内 showOfflineModal 函数替换 --- */
showOfflineModal(data) {
    const modal = document.getElementById('offline-modal');
    const mapSection = document.getElementById('main-map-section');

    // 1. 挂载并显示
    mapSection.appendChild(modal);
    modal.style.display = 'flex';

    const body = document.getElementById('offline-table-body');
    body.innerHTML = data.map((n, i) => {

        return `
            <tr>
                <td>${i + 1}</td>
                <td>${n.region}</td>
                <td style="color:#f5222d; font-weight:bold;">${n.deviceId}</td>
                <td>1150.4</td>
                <td>5.58</td>
                <td>6</td>
            </tr>
        `;
    }).join('');

    // 3. 联动过滤逻辑：自动勾选离线点及对应区域
    const offlineIds = Object.keys(mapModule.pMeta).filter(id =>
        !mapModule.pMeta[id].isOnline && mapModule.pMeta[id].type === 'SURFACE'
    );
    const offlineRegions = [...new Set(offlineIds.map(id => mapModule.pMeta[id].region))];

    // 4. 同步左侧导航状态：确保“地质写实”模块处于激活状态
        const surfaceNavBtn = document.querySelector('.side-nav-item[onclick*="surface.html"]');
        if (typeof appLogic !== 'undefined') {
            appLogic.switchType('SURFACE', surfaceNavBtn);
        }



    mapFilterModule.selectedPoints = offlineIds;
    mapFilterModule.selectedRegions = offlineRegions;
    mapFilterModule.syncUI(); // 执行模型同步
    setTimeout(() => {
            mapModule.focus('SURFACE');
        }, 100);

    // 4. UI 禁用与变灰逻辑 (区域和监测点)
    const regBtn = document.getElementById('map-region-btn');
    const pointInp = document.getElementById('map-point-input');
    [regBtn, pointInp].forEach(el => {
        if(el) {
            el.disabled = true;
            el.style.backgroundColor = '#f5f5f5';
            el.style.color = '#999';
            el.style.cursor = 'not-allowed';
            el.style.opacity = '0.8';
        }
    });

    // 5. 时间范围与频率清空
    const start = document.getElementById('date-start');
    const end = document.getElementById('date-end');
    if(start) start.value = "";
    if(end) end.value = "";
    document.querySelectorAll('.freq-btn').forEach(btn => btn.classList.remove('active'));
}
};

const appLogic = {
    switchType(type, btn) {
        mapModule.isDetailMode = false;
        document.querySelectorAll('.point-obj').forEach(p => {
            p.style.display = (type === 'ALL' || p.classList.contains(`type-${type}`)) ? 'block' : 'none';
            p.classList.remove('point-focus-center');
        });
        if (btn) {
            document.querySelectorAll('.side-nav-item').forEach(n => n.classList.remove('active'));
            btn.classList.add('active');
        }
        const resetBtn = document.getElementById('reset-gnss-btn');
        if (resetBtn) resetBtn.style.display = 'none';
        if (type !== 'ALL') mapModule.focus(type);
        const gnssPoints = document.querySelectorAll('.point-obj.type-GNSS');
        gnssPoints.forEach(p => {
            p.classList.remove('breathe', 'point-glow-active');
            const meta = mapModule.pMeta[p.id];
            if (meta && meta.isOnline && meta.alarmIdx === 0) {
                p.style.color = p.style.backgroundColor;
                p.classList.add('breathe', 'point-glow-active');
            }
        });
        const allData = dashModule.getSortedGnssData();
        if (allData.length > 0) dashModule.initSpeedChart(allData[0].id);
    },

/* --- 修改 appLogic.resetGnssFilter 增加时间重置逻辑 --- */
resetGnssFilter() {
    mapModule.isDetailMode = false;

    // 1. 恢复显示所有地质监测点 (SURFACE)
    document.querySelectorAll('.point-obj').forEach(p => {
        const meta = mapModule.pMeta[p.id];
        if (meta && meta.type === 'SURFACE') {
            p.style.display = 'block';
            p.classList.remove('point-focus-center', 'breathe', 'point-glow-active');

            // 恢复默认状态下一级告警点的呼吸效果
            if (meta.isOnline && meta.alarmIdx === 0) {
                p.classList.add('breathe', 'point-glow-active');
            }
        } else {
            // 隐藏其他非 SURFACE 类型的点位
            p.style.display = 'none';
        }
    });

    // 2. 【新增：时间重置逻辑】
    // 恢复默认时间范围（一天内）及按钮激活状态
    const defaultTimeBtn = document.querySelector('#time-engine-bar .freq-btn');
    if (defaultTimeBtn && typeof mapModule !== 'undefined') {
        mapModule.setTime(1, defaultTimeBtn); // 重置为 1 天并刷新数据
    }

    // 3. 视图重置：回到全图状态
    setTimeout(() => {
        mapModule.focus('SURFACE');
    }, 100);

    // 4. UI 状态重置：隐藏关闭按钮
    const resetBtn = document.getElementById('reset-gnss-btn');
    if (resetBtn) resetBtn.style.display = 'none';

    // 5. 刷新右侧统计面板与轨迹图
    dashModule.currentPage = 1;
    dashModule.renderWarningTable();
    const allData = dashModule.getSortedGnssData();
    if (allData.length > 0) {
        // 刷新下方速度曲线图，使其同步最新的时间范围
        dashModule.initSpeedChart(allData[0].id);
    }
}
};

const analysisModule = {
    charts: { curve: null, vector: null },
    selectedMetricsMap: {},
    selectedRegions: ['全部'],
    selectedPoints: [],
    selectedGlobalMetrics: ['XY速度(mm/h)'],
    tMultiplier: 1,
    tableFreq: 'hour',
    metricPage: 1,
    metricPageSize: 6,
/* 找到 analysisModule 并在其定义中修改以下变量 */
allMetrics: [
    'X速度(mm/h)', 'Y速度(mm/h)', 'H速度(mm/h)', 'XY速度(mm/h)', 'XYH速度(mm/h)',
    'X位移(mm)', 'Y位移(mm)', 'H位移(mm)', 'XY位移(mm)', 'XYH位移(mm)',
    'X累积位移(mm)', 'Y累积位移(mm)', 'H累积位移(mm)', 'XY累积位移(mm)', 'XYH累积位移(mm)',
    'X加速度(mm/h²)', 'Y加速度(mm/h²)', 'H加速度(mm/h²)', '切线角（°）' // 新增 4 项指标
],
    deviceColors: ['#5470c6', '#91cc75', '#fac858', '#ee6666', '#73c0de', '#3ba272', '#fc8452', '#9a60b4', '#ea7ccc'],
    lineStyles: ['solid', 'dashed', 'dotted', 'dashDot'],

// 确保 script.js 中的 analysisModule.setQuickTime 与此一致
setQuickTime(days, btn) {
    // 1. 切换按钮高亮（变为蓝色）
    document.querySelectorAll('#analysis-modal .freq-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');

    const now = new Date();
    const start = new Date();

    if (days === 1) {
        // 核心修改：设置为当前时间往前推 24 小时，实现“近24小时”
        start.setTime(now.getTime() - 24 * 60 * 60 * 1000);
    } else {
        // 一周内或一个月内，保持 0 点逻辑
        start.setDate(now.getDate() - days);
        start.setHours(0, 0, 0, 0);
    }

    // 格式化为 YYYY-MM-DDTHH:mm (datetime-local 要求的格式)
    const offset = now.getTimezoneOffset() * 60000;
    const formatISO = (d) => new Date(d - offset).toISOString().slice(0, 16);

    document.getElementById('an-start').value = formatISO(start);
    document.getElementById('an-end').value = formatISO(now);

    // 更新数据计算倍率并执行查询
    this.tMultiplier = Math.max(0.1, (now - start) / (24 * 3600000));
    this.query();
},

// 替换 script.js 中的 analysisModule.initFilter 函数
initFilter() {
    if (this.filterInited) return;
    this.filterInited = true;

// 全局点击监听：点击组件外部时收起所有下拉面板
    window.addEventListener('click', (e) => {
        // 1. 处理区域和监测点下拉框
        if (!e.target.closest('.filter-group') && !e.target.closest('.custom-dropdown-content')) {
            document.querySelectorAll('.custom-dropdown-content').forEach(d => d.style.display = 'none');
        }

        // 2. [新增] 处理指标选择下拉栏
        const metricBtn = document.getElementById('metric-select-btn');
        const metricMenu = document.getElementById('metric-items-container');
        if (metricMenu && metricMenu.style.display === 'block') {
            // 如果点击的既不是按钮本身，也不是菜单内部，则收起
            if (!metricBtn.contains(e.target) && !metricMenu.contains(e.target)) {
                metricMenu.style.display = 'none';
            }
        }
    });

    // 初始化区域：默认全选
    const allRegions = ['全部', '北帮', '南帮', '东帮', '西帮', '中央区'];
    this.selectedRegions = [...allRegions];

    // 初始化监测点：默认全选
    const allGnssIds = Object.keys(mapModule.pMeta).filter(id => mapModule.pMeta[id]?.type === 'GNSS');
    this.selectedPoints = [...allGnssIds];

    // 默认勾选全部指标（如您所求，初始化为完整数组）
    this.selectedGlobalMetrics = [...this.allMetrics];

    // 关键：立即执行指标选择器的渲染和标签更新
    this.renderMetricSelector();
    this.updateMetricButtonLabel();
    this.syncFilterUI();
},

// 替换 script.js 中的 analysisModule.toggleDropdown 函数
toggleDropdown(id, e) {
    if (e) e.stopPropagation();
    const el = document.getElementById(id);
    if (!el) return;
    const isShow = el.style.display === 'block';

    // 关闭所有其他下拉框
    document.querySelectorAll('.custom-dropdown-content').forEach(d => d.style.display = 'none');

    el.style.display = isShow ? 'none' : 'block';

    if (el.style.display === 'block') {
        const rect = el.getBoundingClientRect();
        if (rect.right > window.innerWidth) {
            el.style.left = 'auto';
            el.style.right = '0';
        }

        // 核心修复：点击打开点位下拉框时，传入空值 '' 渲染，不带入输入框现有的 ID 过滤
        if (id === 'an-point-dropdown') {
            this.renderPoints('');
        } else if (id === 'an-region-dropdown') {
            this.renderRegions();
        }
    }
},

    handleItemClick(el, event, type) {
        if (event) event.stopPropagation();
        if (event.target.tagName === 'INPUT') return;
        const cb = el.querySelector('input[type="checkbox"]');
        if (cb) {
            cb.checked = !cb.checked;
            type === 'region' ? this.handleRegionChange(cb) : this.handlePointChange(cb);
        }
    },

    formatLabel(list) {
        if (!list || list.length === 0) return '选择区域';
        return list.length <= 2 ? list.join('、') : `${list.slice(0, 2).join('、')}...`;
    },

    renderRegions() {
        const regions = ['全部', '北帮', '南帮', '东帮', '西帮', '中央区'];
        const container = document.getElementById('an-region-dropdown');
        if (!container) return;
        container.innerHTML = regions.map(reg => `
            <div class="custom-dropdown-item" onclick="analysisModule.handleItemClick(this, event, 'region')">
                <input type="checkbox" value="${reg}" ${this.selectedRegions.includes(reg) ? 'checked' : ''} onchange="analysisModule.handleRegionChange(this)">
                <span style="${reg === '全部' ? 'font-weight:bold; color:#1c3d90;' : ''}">${reg}</span>
            </div>`).join('');
    },

getDisplayPoints(filterVal = '') {
    // 【修改点】：将过滤类型从 'GNSS' 改为 'SURFACE'
    const allSurface = Object.keys(mapModule.pMeta)
        .filter(id => mapModule.pMeta[id].type === 'SURFACE')
        .map(id => ({ id, ...mapModule.pMeta[id] }));

    let list = [];
    if (this.selectedRegions.length === 0 || this.selectedRegions.includes('全部')) {
        list = allSurface;
    } else {
        const cleanRegions = this.selectedRegions.filter(r => r !== '全部');
        list = allSurface.filter(p => cleanRegions.includes(p.region));
    }

    if (filterVal && filterVal !== '全部' && !filterVal.includes('、')) {
        list = list.filter(p =>
            p.deviceId.toLowerCase().includes(filterVal.toLowerCase()) ||
            // 【修改点】：适配 SURFACE 编号搜索
            p.deviceId.replace('SURFACE','').includes(filterVal)
        );
    }
    return list;
},

renderPoints(filterVal = '') {
    const container = document.getElementById('an-point-dropdown');
    if (!container) return;

    const displayList = this.getDisplayPoints(filterVal);
    // 判断当前列表中的点是否被全部勾选（用于控制“全部监测点”复选框）
    const isAllChecked = displayList.length > 0 && displayList.every(p => this.selectedPoints.includes(p.id));

    const allHtml = `
        <div class="custom-dropdown-item" style="border-bottom: 1px solid #eee; margin-bottom: 5px;" onclick="analysisModule.handleItemClick(this, event, 'point')">
            <input type="checkbox" value="全部" ${isAllChecked ? 'checked' : ''} onchange="analysisModule.handlePointChange(this)">
            <span style="font-weight:bold; color:#1c3d90;">全部</span>
        </div>`;

    // 核心渲染：只要在 displayList 里的点都会显示，checked 状态取决于 selectedPoints 数组
    const itemsHtml = displayList.map(p => `
        <div class="custom-dropdown-item" onclick="analysisModule.handleItemClick(this, event, 'point')">
            <input type="checkbox" value="${p.id}" ${this.selectedPoints.includes(p.id) ? 'checked' : ''} onchange="analysisModule.handlePointChange(this)">
            <span>${p.deviceId} <small style="color:#999">(${p.region})</small></span>
        </div>`).join('');

    container.innerHTML = displayList.length > 0 ? (allHtml + itemsHtml) : '<div style="padding:10px; color:#999; text-align:center;">当前区域内暂无监测点</div>';
},

handleRegionChange(cb) {
    const val = cb.value;
    const allRegions = ['北帮', '南帮', '东帮', '西帮', '中央区'];
    // 【修改点】：将联动目标改为 SURFACE 类型
    const allSurfaceIds = Object.keys(mapModule.pMeta).filter(id => mapModule.pMeta[id].type === 'SURFACE');        if (cb.value === '全部') {
            this.selectedRegions = cb.checked ? ['全部', ...allRegions] : [];
            this.selectedPoints = cb.checked ? [...allSurfaceIds] : [];
        } else {
            if (cb.checked) {
                if (!this.selectedRegions.includes(cb.value)) this.selectedRegions.push(cb.value);
                allGnssIds.filter(id => mapModule.pMeta[id]?.region === cb.value).forEach(id => { if (!this.selectedPoints.includes(id)) this.selectedPoints.push(id); });
                if (this.selectedRegions.filter(r => r !== '全部').length === allRegions.length) this.selectedRegions.push('全部');
            } else {
                this.selectedRegions = this.selectedRegions.filter(r => r !== cb.value && r !== '全部');
                const regionPoints = allGnssIds.filter(id => mapModule.pMeta[id]?.region === cb.value);
                this.selectedPoints = this.selectedPoints.filter(id => !regionPoints.includes(id));
            }
        }
        this.syncFilterUI();
        this.query();
    },

// 1. 修改区域切换逻辑：移除 query() 触发
handleRegionToggle(val, cb) {
    if (val === '全部') {
        this.selectedRegions = cb.checked ? ['全部', '北帮', '南帮', '西帮', '东帮', '中央区'] : [];
    } else {
        if (cb.checked) {
            if (!this.selectedRegions.includes(val)) this.selectedRegions.push(val);
        } else {
            this.selectedRegions = this.selectedRegions.filter(r => r !== val && r !== '全部');
        }
    }
    this.renderRegionSelector();
    this.updateRegionButtonLabel();
    // 关键修改：此处不再调用 query()，选择区域不刷新图表
},

// 2. 修改监测点切换逻辑：实现限定区域全选并触发 query()
handlePointChange(cb) {
    const val = cb.value;
    // 获取当前分析窗口可见的监测点列表
    const currentVisibleList = this.getDisplayPoints('');
    const currentVisibleIds = currentVisibleList.map(p => p.id);

    if (val === '全部') {
        if (cb.checked) {
            // 全选当前区域内的点
            currentVisibleList.forEach(p => {
                if (!this.selectedPoints.includes(p.id)) this.selectedPoints.push(p.id);
            });
        } else {
            // 仅取消当前区域内的点
            this.selectedPoints = this.selectedPoints.filter(id => !currentVisibleIds.includes(id));
        }
    } else {
        if (cb.checked) {
            if (!this.selectedPoints.includes(val)) this.selectedPoints.push(val);
        } else {
            this.selectedPoints = this.selectedPoints.filter(p => p !== val);
        }
    }

    this.syncFilterUI();
    this.query(); // 在此处触发结果：执行查询并渲染图表/表格
},

    filterPointList(val) { this.renderPoints(val); },
// 在 script.js 中找到 mapFilterModule.handlePointInput 并修改：
handlePointInput() {
    const input = document.getElementById('map-point-input');
    if (!input) return;
    const val = input.value.trim();
    // 【修改点】：获取所有 SURFACE 类型点位
    const allSurface = Object.keys(mapModule.pMeta).filter(id => mapModule.pMeta[id].type === 'SURFACE');
    const allRegions = ['北帮', '南帮', '东帮', '西帮', '中央区'];

    if (val === '' || val === '全部' || val === '全部写实') {
        if (val === '全部' || val === '全部写实') {
            this.selectedPoints = [...allSurface];
            this.selectedRegions = ['全部', ...allRegions];
        } else {
            this.selectedPoints = [];
            this.selectedRegions = [];
        }
        this.syncUI();
        return;
    }

    // 解析输入内容
    const parts = val.split(/[、,，\s]/).map(p => p.trim()).filter(p => p !== '');
    const newSelectedPoints = [];
    const newSelectedRegions = [];

    parts.forEach(part => {
        // 【修改点】：识别 SURFACE 编号
        let targetNum = part.replace(/SURFACE/i, '');
        const matchedId = allSurface.find(id => mapModule.pMeta[id].deviceId.replace('SURFACE', '') === targetNum);

        if (matchedId) {
            newSelectedPoints.push(matchedId);
            const meta = mapModule.pMeta[matchedId];
            if (!newSelectedRegions.includes(meta.region)) {
                newSelectedRegions.push(meta.region);
            }
        }
    });

    this.selectedPoints = newSelectedPoints;
    this.selectedRegions = newSelectedRegions;
    if (this.selectedRegions.length === 5) this.selectedRegions.push('全部');

    this.syncUI();
},

// 替换 script.js 中的 analysisModule.syncFilterUI 函数
syncFilterUI() {
    // 处理区域标签显示
    const regionLabel = document.getElementById('an-region-label');
    if (regionLabel) {
        const activeRegs = this.selectedRegions.filter(r => r !== '全部');
        if (this.selectedRegions.includes('全部') && activeRegs.length >= 5) {
            regionLabel.innerText = '全部区域';
        } else {
            regionLabel.innerText = this.formatLabel(activeRegs) || '选择区域';
        }
    }

    // 处理监测点输入框文字
    const input = document.getElementById('an-point-input');
    if (input) {
        const allGnssCount = Object.keys(mapModule.pMeta).filter(id => mapModule.pMeta[id]?.type === 'GNSS').length;
        if (this.selectedPoints.length > 0 && this.selectedPoints.length >= allGnssCount) {
            input.value = "全部";
        } else {
            const names = this.selectedPoints.map(id => mapModule.pMeta[id]?.deviceId?.replace('GNSS', ''));
            input.value = names.join('、');
        }
    }

    // 重新渲染下拉列表中的 DOM 元素
    this.renderRegions();
    this.renderPoints('');
},

// 替换 script.js 中的 analysisModule.getLogicData 函数
/* 替换 analysisModule.getLogicData */
getLogicData(devId, timestamp, metricIdx = 0) {
    const meta = mapModule.pMeta[devId] || { alarmIdx: 4 };
    const seed = parseInt(devId.replace('pt-', '')) || 0;
    const multiplier = this.tMultiplier || 1;

    // 基础速度逻辑
    let baseSpeed = [8.5, 5.5, 4.2, 3.2, 0.6][meta.alarmIdx] || 0.6;
    baseSpeed += (seed % 10) * 0.05 + (metricIdx * 0.02);

    const phase = seed * 1.5 + metricIdx;
    const wave = Math.sin(timestamp / 3600000 + phase);
    const noise = Math.sin(timestamp / 600000 * (seed % 5 + 1)) * 0.1;

    // 逻辑判定：
    if (metricIdx >= 5 && metricIdx < 10) { // 位移
        return parseFloat((baseSpeed * 24 * multiplier * (0.8 + noise)).toFixed(2));
    }
    if (metricIdx >= 10 && metricIdx < 15) { // 累积位移
        return parseFloat((baseSpeed * 48 * multiplier * (1 + noise * 0.2)).toFixed(2));
    }
    if (metricIdx >= 15 && metricIdx < 18) { // X/Y/H 加速度
        // 加速度模拟：速度波动的导数，量级较小
        return parseFloat((Math.cos(timestamp / 3600000 + phase) * 0.05 + noise * 0.1).toFixed(3));
    }
    if (metricIdx === 18) { // 切线角
        // 模拟逻辑：基于 X, Y 的分量感，通常在 10-60 度之间波动
        const angleBase = 15 + (seed % 30);
        return parseFloat((angleBase + wave * 5).toFixed(1));
    }

    // 速度类
    return parseFloat(Math.max(0.01, baseSpeed + wave * 0.5 + noise).toFixed(2));
},

// 替换 analysisModule 内部的 open 函数
// 替换 analysisModule 内部的 open 函数，解决按钮闪烁问题
open(targetMeta) {
    const modal = document.getElementById('analysis-modal');
    if (modal) modal.style.display = 'flex';

    this.initFilter();

    // 1. 更新最大时间约束
    timeUtils.updateMaxConstraints();

    // 2. 先执行手动时间变更校验（重置所有按钮状态并计算初始倍率）
    // 将此调用提前，防止它覆盖后续的按钮选中逻辑
    this.handleManualTimeChange();

    const modalBtns = document.querySelectorAll('#analysis-modal .freq-btn');

    if (targetMeta) {
        // --- 场景一：从地图监测点点击进入 ---
        const homeStart = document.getElementById('date-start')?.value;
        const homeEnd = document.getElementById('date-end')?.value;
        if (homeStart && homeEnd) {
            document.getElementById('an-start').value = homeStart;
            document.getElementById('an-end').value = homeEnd;
        }

        const homeActiveBtn = document.querySelector('#time-engine-bar .freq-btn.active');
        if (homeActiveBtn) {
            const btnText = homeActiveBtn.innerText;
            const matchBtn = Array.from(modalBtns).find(b => b.innerText === btnText);
            if (matchBtn) matchBtn.classList.add('active'); // 继承首页按钮状态
        }
        this.selectedPoints = [targetMeta.id];
        this.selectedRegions = [targetMeta.region];
    } else {
        // --- 场景二：点击右下角速度曲线看板进入 ---
        // 核心修复：在 handleManualTimeChange 之后执行 setQuickTime
        // setQuickTime 内部会设置时间、倍率、查询数据，并重新加上 .active 类名
        const modalOneDayBtn = document.querySelector('#analysis-modal .freq-btn');
        if (modalOneDayBtn) {
            this.setQuickTime(1, modalOneDayBtn);
        }

        const sortedData = dashModule.getSortedGnssData();
        if (sortedData.length > 0) {
            const firstMeta = mapModule.pMeta[sortedData[0].id];
            this.selectedPoints = [firstMeta.id];
            this.selectedRegions = [firstMeta.region];
            targetMeta = firstMeta;
        }
    }

    this.syncFilterUI();
    if (targetMeta) {
        const input = document.getElementById('an-point-input');
        if (input) input.value = targetMeta.deviceId.replace('GNSS', '');
    }

    // 因为 setQuickTime 或 handleManualTimeChange 已经处理过 query，此处仅做兜底刷新
    this.query();
},

// 修改 script.js 中的 analysisModule.handleManualTimeChange
handleManualTimeChange() {
    // 移除快捷按钮高亮
    document.querySelectorAll('#analysis-modal .freq-btn').forEach(btn => btn.classList.remove('active'));

    const sInp = document.getElementById('an-start');
    const eInp = document.getElementById('an-end');
    const now = new Date();

    if (sInp.value && eInp.value) {
        const start = new Date(sInp.value);
        const end = new Date(eInp.value);

        // 执行严格校验
        if (start > now || end > now) {
            alert("所选时间不得晚于当前时刻");
            this.setQuickTime(1, document.querySelector('#analysis-modal .freq-btn'));
            return;
        }
        if (start.getTime() === end.getTime()) {
            alert("起始时间与终止时间不得相同");
            return;
        }
        if (start > end) {
            alert("初始时间不得晚于终止时间");
            return;
        }

        // 更新全局数据倍率
        this.tMultiplier = Math.max(0.1, (end - start) / (24 * 3600000));
    }
},

    close() { document.getElementById('analysis-modal').style.display = 'none'; },
    query() { this.renderCurveChart(); this.renderVectorChart(); this.renderTable(); },

// 替换 script.js 中的 analysisModule.renderCurveChart 函数
renderCurveChart() {
    const el = document.getElementById('curve-chart-main');
    if (!el) return;

    if (this.charts.curve) {
        this.charts.curve.dispose();
        this.charts.curve = null;
    }
    if (this.selectedPoints.length === 0) return;

    this.charts.curve = echarts.init(el);
    const startVal = document.getElementById('an-start').value;
    const endVal = document.getElementById('an-end').value;
    const start = new Date(startVal), end = new Date(endVal);
    const totalHours = (end - start) / 3600000;
    let stepMs = totalHours <= 24 ? 1800000 : (totalHours <= 744 ? 3600000 : 86400000);

    const series = [];
    const richLineStyles = ['solid', 'dashed', 'dotted', 'dashDot', [5, 5]];

    this.selectedPoints.forEach((devId, pIdx) => {
        const meta = mapModule.pMeta[devId] || { deviceId: devId };
        const baseColor = this.deviceColors[pIdx % this.deviceColors.length];
        this.selectedGlobalMetrics.forEach((metric, mIdx) => {
            const metricFullIdx = this.allMetrics.indexOf(metric);
            const dataPoints = [];
            for (let t = start.getTime(); t <= end.getTime(); t += stepMs) {
                dataPoints.push([t, this.getLogicData(devId, t, metricFullIdx)]);
            }
            const opacity = 1 - (mIdx % 3) * 0.25;
            const metricColor = baseColor.replace('rgb', 'rgba').replace(')', `, ${opacity})`);
            series.push({
                name: `${meta.deviceId}-${metric}`,
                type: 'line', smooth: true, showSymbol: false,
                data: dataPoints,
                lineStyle: { width: 2, color: metricColor, type: richLineStyles[mIdx % richLineStyles.length] }
            });
        });
    });

this.charts.curve.setOption({
        tooltip: {
            trigger: 'axis',
            confine: true,
            enterable: true,
            extraCssText: 'max-height: 300px; overflow-y: auto; pointer-events: auto;',
            axisPointer: { type: 'cross' },
            /* --- 1. 修复：动态位置计算，避开鼠标和曲线焦点 --- */
            position: function (point, params, dom, rect, size) {
                const x = point[0]; // 鼠标 x 坐标
                const y = point[1]; // 鼠标 y 坐标
                const viewWidth = size.viewSize[0];
                const viewHeight = size.viewSize[1];
                const boxWidth = size.contentSize[0];
                const boxHeight = size.contentSize[1];

                // 默认偏移量
                const offset = 20;
                let posX = x + offset;
                let posY = y + offset;

                // 如果右侧空间不足，显示在左侧
                if (posX + boxWidth > viewWidth) {
                    posX = x - boxWidth - offset;
                }
                // 如果下方空间不足，显示在上方
                if (posY + boxHeight > viewHeight) {
                    posY = y - boxHeight - offset;
                }

                return [posX, posY];
            }
        },
        /* --- 2. 修复：还原横坐标放缩功能 (DataZoom) --- */
        dataZoom: [
            {
                type: 'inside', // 允许鼠标滚轮直接缩放
                xAxisIndex: 0,
                filterMode: 'none'
            },
            {
                type: 'slider', // 下方显示滑动条
                height: 20,
                bottom: 5,
                borderColor: 'transparent',
                backgroundColor: '#e2e2e2',
                fillerColor: 'rgba(133, 198, 241, 0.3)',
                handleStyle: { color: '#1c3d90' },
                xAxisIndex: 0,
                filterMode: 'none'
            }
        ],
        legend: {
            top: '5%',
            type: 'scroll',
            pageIconSize: 12
        },
        grid: { top: 80, bottom: 60, left: 60, right: 40 }, // 调整底部间距留给 DataZoom
        xAxis: {
            type: 'time',
            axisLabel: { color: '#888', fontSize: 11 },
            splitLine: { show: true, lineStyle: { color: '#f0f0f0' } }
        },
        yAxis: {
            type: 'value',
            scale: true,
            axisLabel: { color: '#888' },
            splitLine: { lineStyle: { color: '#f0f0f0' } }
        },
        series: series
    });
},

// 替换 script.js 中的 analysisModule.renderVectorChart 函数
renderVectorChart() {
    const el = document.getElementById('vector-chart-main');
    if (!el || !this.charts) return;

    if (this.charts.vector) {
        this.charts.vector.dispose();
        this.charts.vector = null;
    }
    if (this.selectedPoints.length === 0) return;

    this.charts.vector = echarts.init(el);
    const start = new Date(document.getElementById('an-start').value);
    const end = new Date(document.getElementById('an-end').value);
    const freqType = document.getElementById('traj-freq').value;

    // 1. 根据频率计算段数 (例如: 24小时 / 1小时 = 24段)
    const freqMs = { 'hour': 3600000, 'day': 86400000, 'week': 604800000 }[freqType];
    const segments = Math.floor((end - start) / freqMs);
    const pointCount = segments + 1;

    const series = this.selectedPoints.map((devId, pIdx) => {
        const meta = mapModule.pMeta[devId] || { alarmIdx: 4 };
        const seed = parseInt(devId.replace('pt-', '')) || 0;
        const baseAngle = (seed * 137.5) % 360;
        const speed = [2.2, 1.8, 1.2, 0.8, 0.3][meta.alarmIdx] || 0.3;
        const baseColor = this.deviceColors[pIdx % this.deviceColors.length];

        let curX = 0, curY = 0;
        // 初始点不带箭头
        const pathData = [{ value: [0, 0], symbol: 'none' }];

        for (let i = 1; i < pointCount; i++) {
            const prevX = curX, prevY = curY;
            // 计算随机位移
            const dx = Math.cos(baseAngle * Math.PI/180) * speed + (Math.random()-0.5)*0.2;
            const dy = Math.sin(baseAngle * Math.PI/180) * speed + (Math.random()-0.5)*0.2;
            curX += dx;
            curY += dy;

            // [核心逻辑]：为每一段线段的终点计算箭头旋转角度
            const angle = Math.atan2(dy, dx) * 180 / Math.PI - 90;

            pathData.push({
                value: [parseFloat(curX.toFixed(2)), parseFloat(curY.toFixed(2))],
                symbol: 'arrow', // 每一段都显示箭头
                symbolRotate: angle,
                symbolSize: 8
            });
        }

        return {
            name: meta.deviceId,
            type: 'line',
            smooth: false,    // 强制直线
            data: pathData,
            lineStyle: { width: 2, color: baseColor },
            itemStyle: { color: baseColor }
        };
    });

    this.charts.vector.setOption({
        tooltip: {
            trigger: 'item',
            confine: true,
            position: function (point, params, dom, rect, size) {
                const x = point[0], boxW = size.contentSize[0], viewW = size.viewSize[0];
                return [x + (x + boxW > viewW ? -boxW - 20 : 20), point[1] + 20];
            }
        },
        legend: { bottom: 5, type: 'scroll' },
        grid: { top: 40, bottom: 60, left: 60, right: 40 },
        xAxis: { name: 'X位移(mm)', scale: true, splitLine: { show: true, lineStyle: { type: 'dashed', color: '#eee' } } },
        yAxis: { name: 'Y位移(mm)', scale: true, splitLine: { show: true, lineStyle: { type: 'dashed', color: '#eee' } } },
        series
    });
},

// 在 script.js 的 analysisModule 中替换此函数
renderTable() {
    const head = document.getElementById('full-table-head'),
          body = document.getElementById('full-table-body');
    if (!head || !body) return;

    if (this.selectedPoints.length === 0) {
        head.innerHTML = "";
        body.innerHTML = '<tr><td colspan="26" style="text-align:center; padding:30px; color:#999;">请先选择监测点进行查询</td></tr>';
        return;
    }

    // 定义表头
    const cols = ['序号', '区域', '编号', '时间', '基准X', '基准Y', '基准H', 'X位移(mm)', 'Y位移(mm)', 'H位移(mm)', 'XY位移(mm)', 'XYH位移(mm)', 'X累积位移(mm)', 'Y累积位移(mm)', 'H累积位移(mm)', 'XY累积位移(mm)', 'XYH累积位移(mm)', 'X速度(mm/h)', 'Y速度(mm/h)', 'H速度(mm/h)', 'XY速度(mm/h)', 'XYH速度(mm/h)', 'X加速度(mm/h²)', 'Y加速度(mm/h²)', 'H加速度(mm/h²)', '切线角（°）'];
    head.innerHTML = `<tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr>`;

    // 获取动态时间范围和频率
    const start = new Date(document.getElementById('an-start').value);
    const end = new Date(document.getElementById('an-end').value);
    const msMap = { 'hour': 3600000, 'day': 86400000, 'week': 604800000, 'month': 2592000000 };
    const interval = msMap[this.tableFreq || 'hour'];

    let html = "", rowNum = 1;

    // 遍历每一个选中的点位
this.selectedPoints.forEach(devId => {
    const meta = mapModule.pMeta[devId] || { region: '未知', deviceId: devId };

    for (let currentTs = start.getTime(); currentTs <= end.getTime(); currentTs += interval) {
        // 批量获取关键数据
        const spX = this.getLogicData(devId, currentTs, 0);
        const spY = this.getLogicData(devId, currentTs, 1);
        const spH = this.getLogicData(devId, currentTs, 2);
        const spXY = this.getLogicData(devId, currentTs, 3);
        const spXYH = this.getLogicData(devId, currentTs, 4);

        const accX = this.getLogicData(devId, currentTs, 15);
        const accY = this.getLogicData(devId, currentTs, 16);
        const accH = this.getLogicData(devId, currentTs, 17);
        const tAngle = this.getLogicData(devId, currentTs, 18);

        html += `
            <tr>
                <td>${rowNum++}</td>
                <td>${meta.region}</td>
                <td style="font-weight:bold; color:#1c3d90">${meta.deviceId}</td>
                <td>${new Date(currentTs).toLocaleString()}</td>
                <td>2450.55</td><td>1300.12</td><td>1150.00</td> <td>0.84</td><td>0.67</td><td>0.01</td><td>8.40</td><td>10.08</td> <td>186.47</td><td>149.18</td><td>5.20</td><td>261.06</td><td>298.35</td> <td>${spX}</td><td>${spY}</td><td>${spH}</td><td>${spXY}</td><td>${spXYH}</td> <td style="color:#666">${accX}</td>
                <td style="color:#666">${accY}</td>
                <td style="color:#666">${accH}</td> <td style="font-weight:bold; color:#1c3d90">${tAngle}°</td> </tr>`;

        if (rowNum > 2000) break;
    }
});
body.innerHTML = html;
},
    toggleMetricMenu(e) { if (e) e.stopPropagation(); const menu = document.getElementById('metric-items-container'); if (menu) menu.style.display = (menu.style.display === 'block') ? 'none' : 'block'; },
// 替换 script.js 中的 analysisModule.renderMetricSelector 函数
renderMetricSelector() {
const container = document.getElementById('metric-items-container');
    if (!container) return;

    const groups = [
        { name: '速度指标 (mm/h)', start: 0, end: 5 },
        { name: '位移指标 (mm)', start: 5, end: 10 },
        { name: '累积位移 (mm)', start: 10, end: 15 },
        { name: '派生指标 (加速度/角度)', start: 15, end: 19 } // 新增分组
    ];

    let html = `
        <div class="multi-item" style="border-bottom: 2px solid #eee; margin-bottom: 5px; background: #f8fbff;">
            <input type="checkbox" id="met-an-all"
                   ${this.selectedGlobalMetrics.length === this.allMetrics.length ? 'checked' : ''}
                   onchange="analysisModule.handleMetricToggle(this)" value="全部">
            <label for="met-an-all" style="font-weight:bold; color:#1c3d90;">全选所有指标</label>
        </div>
    `;

    groups.forEach(group => {
        html += `<div class="menu-group-title">${group.name}</div>`;
        const subMetrics = this.allMetrics.slice(group.start, group.end);
        subMetrics.forEach(metric => {
            html += `
                <div class="multi-item sub-item">
                    <input type="checkbox" id="met-an-${metric}" value="${metric}"
                           ${this.selectedGlobalMetrics.includes(metric) ? 'checked' : ''}
                           onchange="analysisModule.handleMetricToggle(this)">
                    <label for="met-an-${metric}">${metric}</label>
                </div>`;
        });
    });

    container.innerHTML = html;
},
// 替换 script.js 中的 analysisModule.handleMetricToggle 函数
handleMetricToggle(cb) {
    const val = cb.value;

    if (val === '全部') {
        // 如果勾选“全部”，则填充所有指标；否则清空
        this.selectedGlobalMetrics = cb.checked ? [...this.allMetrics] : [];
    } else {
        // 单个指标逻辑
        if (cb.checked) {
            if (!this.selectedGlobalMetrics.includes(val)) this.selectedGlobalMetrics.push(val);
        } else {
            this.selectedGlobalMetrics = this.selectedGlobalMetrics.filter(m => m !== val);
        }
    }

    // 更新 UI 状态
    this.renderMetricSelector();
    this.updateMetricButtonLabel();

    // 指标变化仅重绘曲线，不影响矢量图
    this.renderCurveChart();
    this.renderTable();
},
// 1. 优化指标按钮标签显示逻辑
updateMetricButtonLabel() {
    const label = document.getElementById('metric-btn-label');
    if (!label) return;

    const count = this.selectedGlobalMetrics.length;
    if (count === 0) {
        label.innerText = "请选择指标...";
        label.className = "placeholder-text";
    } else if (count === this.allMetrics.length) {
        label.innerText = "全部指标已选";
        label.className = "";
    } else {
        // 显示已选数量，而不是截断的字符串
        label.innerText = `已选 ${count} 项指标`;
        label.className = "";
    }
},
    exportChart(type) { const chart = (type === 'curve') ? this.charts.curve : this.charts.vector; if (chart) { const link = document.createElement('a'); link.href = chart.getDataURL({ pixelRatio: 2, backgroundColor: '#fff' }); link.download = `GNSS分析_${type}_${Date.now()}.png`; link.click(); } },
    openExportDialog() { this.openExportDialogLogic(); },
// 替换 script.js 中的 analysisModule.openExportDialogLogic 函数
// 替换 script.js 中的 analysisModule.openExportDialogLogic 函数
openExportDialogLogic() {
    const container = document.getElementById('export-metric-list');
    if (!container) return;

    const exportCols = ['基准X', '基准Y', '基准H', 'X位移(mm)', 'Y位移(mm)', 'H位移(mm)', 'XY位移(mm)', 'XYH位移(mm)', 'X累积位移(mm)', 'Y累积位移(mm)', 'H累积位移(mm)', 'XY累积位移(mm)', 'XYH累积位移(mm)', 'X速度(mm/h)', 'Y速度(mm/h)', 'H速度(mm/h)', 'XY速度(mm/h)', 'XYH速度(mm/h)', 'X加速度(mm/h²)', 'Y加速度(mm/h²)', 'H加速度(mm/h²)', '切线角切线角（°）'];

    // 渲染指标列表，默认全部勾选
    container.innerHTML = exportCols.map(col => `
        <div class="multi-item" style="border:none; padding: 5px 10px;">
            <input type="checkbox" class="ex-check" id="ex-col-${col}" value="${col}" checked
                   onchange="analysisModule.syncExportToggleState()">
            <label for="ex-col-${col}" style="cursor:pointer; font-size:13px; color:#444; flex:1;">${col}</label>
        </div>`).join('');

    // 默认开启全选状态
    const allToggle = document.getElementById('ex-all-toggle');
    if (allToggle) allToggle.checked = true;

    document.getElementById('export-panel').style.display = 'flex';
},
toggleAllExport(status) {
    // 批量设置所有指标复选框的状态
    document.querySelectorAll('.ex-check').forEach(cb => {
        cb.checked = status;
    });
},
// 在 analysisModule 对象中新增此函数，用于子项影响父项状态
syncExportToggleState() {
    const allChecks = document.querySelectorAll('.ex-check');
    const allToggle = document.getElementById('ex-all-toggle');
    if (!allToggle) return;

    // 如果有一个没选，全选框就不亮；全选了，全选框才亮
    const isAllChecked = Array.from(allChecks).every(cb => cb.checked);
    allToggle.checked = isAllChecked;
},
    doExport() {
        const checkedBoxes = document.querySelectorAll('.ex-check:checked');
        const selectedCols = Array.from(checkedBoxes).map(cb => cb.value); if (selectedCols.length === 0) { alert('请至少选择一个导出字段'); return; }
        const allTableCols = ['序号', '区域', '编号', '时间', '基准X', '基准Y', '基准H', 'X位移(mm)', 'Y位移(mm)', 'H位移(mm)', 'XY位移(mm)', 'XYH位移(mm)', 'X累积位移(mm)', 'Y累积位移(mm)', 'H累积位移(mm)', 'XY累积位移(mm)', 'XYH累积位移(mm)', 'X速度(mm/h)', 'Y速度(mm/h)', 'H速度(mm/h)', 'XY速度(mm/h)', 'XYH速度(mm/h)', 'X加速度(mm/h²)', 'Y加速度(mm/h²)', 'H加速度(mm/h²)', '切线角（°）'];
        let csvContent = "\ufeff序号,区域,编号,时间," + selectedCols.join(",") + "\n";
        document.querySelectorAll('#full-table-body tr').forEach(row => {
            const cells = row.querySelectorAll('td'); if (cells.length < 4) return;
            let rowData = [cells[0].innerText, cells[1].innerText, cells[2].innerText, cells[3].innerText];
            selectedCols.forEach(col => { const idx = allTableCols.indexOf(col); if (idx !== -1) rowData.push(cells[idx].innerText.replace(/,/g, "")); });
            csvContent += rowData.join(",") + "\n";
        });
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), link = document.createElement("a");
        link.href = URL.createObjectURL(blob); link.download = `GNSS数据分析_${Date.now()}.csv`; link.click();
        document.getElementById('export-panel').style.display = 'none';
    },
    clearAll() {
        this.selectedRegions = ['全部', '北帮', '南帮', '东帮', '西帮', '中央区'];
        this.selectedPoints = Object.keys(mapModule.pMeta).filter(id => mapModule.pMeta[id]?.type === 'GNSS');
        this.selectedGlobalMetrics = ['XY速度(mm/h)']; this.tMultiplier = 1;
        if (this.charts.curve) this.charts.curve.clear(); if (this.charts.vector) this.charts.vector.clear();
        document.getElementById('full-table-head').innerHTML = ""; document.getElementById('full-table-body').innerHTML = "";
        this.syncFilterUI(); this.updateMetricButtonLabel(); this.renderMetricSelector();
    }
};


// ========== 页面初始化 ==========
// 修改 script.js 最后的 window.onload
// 替换 script.js 末尾的 window.onload
// 在 script.js 底部找到 window.onload 进行修改：
window.onload = () => {
    if (typeof backgroundModule !== 'undefined') backgroundModule.init();
    if (typeof headerModule !== 'undefined') headerModule.init();
    if (typeof mapModule !== 'undefined') mapModule.init();
    if (typeof dashModule !== 'undefined') dashModule.init();

    // 【修改点】：设置初始切换类型为 SURFACE
    if (typeof appLogic !== 'undefined') {
        // 自动获取 HTML 中已经带有 .active 类的侧边栏按钮（即地质写实按钮）
        const surfaceBtn = document.querySelector('.side-nav-item.active');
        appLogic.switchType('SURFACE', surfaceBtn);
    }

    if (typeof mapFilterModule !== 'undefined') mapFilterModule.init();

    // 初始化时间约束
    timeUtils.updateMaxConstraints();
    const oneDayBtn = document.querySelector('#time-engine-bar .freq-btn');
    if (oneDayBtn && typeof mapModule !== 'undefined') {
        mapModule.setTime(1, oneDayBtn);
    }
};

// 替换 script.js 底部 DOMContentLoaded 中的逻辑
/* --- 修改 script.js 底部逻辑 --- */
document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        const panels = document.querySelectorAll('.glass-panel');
        panels.forEach(p => {
            if (p.innerText.includes('监测点速度曲线') || p.innerText.includes('裂缝时序矢量轨迹')) {
                // 移除原有的 analysisModule.open() 跳转逻辑
                p.style.cursor = 'default';
                p.onclick = null;
            }
        });
    }, 1000);
});