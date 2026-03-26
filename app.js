/* ── CONSTANTS & GLOBAL STATE ────────────────────────────── */

const RARITY_TIERS = [
    'Consumer Grade', 'Industrial Grade', 'Mil-Spec Grade',
    'Restricted', 'Classified', 'Covert', 'Rare Special Item'
];

const CONDITIONS = [
    { name: 'FN', min: 0.00, max: 0.07, label: 'Factory New' },
    { name: 'MW', min: 0.07, max: 0.15, label: 'Minimal Wear' },
    { name: 'FT', min: 0.15, max: 0.38, label: 'Field-Tested' },
    { name: 'WW', min: 0.38, max: 0.45, label: 'Well-Worn' },
    { name: 'BS', min: 0.45, max: 1.00, label: 'Battle-Scarred' }
];

let windowActiveMaxItems = 10;
let rawDB = {};         // Original dict: Collection Name -> Rarity -> Array of Skins
let flatDB = [];        // Flattened array of all skins for fast filtering
let currentGenre = '';  // Currently selected weapon type (e.g. "Rifle")
let currentRarity = ''; // Currently selected rarity tier (e.g. "Restricted")

function getCondition(floatVal) {
    if (floatVal == null) return '';
    for (const c of CONDITIONS) {
        if (floatVal >= c.min && floatVal <= c.max) return c.name;
    }
    return 'BS';
}

function getConditionLabel(floatVal) {
    if (floatVal == null) return '';
    for (const c of CONDITIONS) {
        if (floatVal >= c.min && floatVal <= c.max) return c.label;
    }
    return 'Battle-Scarred';
}

function getAvailableConditions(minF, maxF) {
    return CONDITIONS.filter(c => minF < c.max && maxF > c.min);
}

/* ── INITIALIZATION ──────────────────────────────────────── */

async function initApp() {
    try {
        const res = await fetch('database.json');
        rawDB = await res.json();

        // Flatten database for easier array-based filtering later
        for (const [collection, rarities] of Object.entries(rawDB)) {
            for (const [rarity, skins] of Object.entries(rarities)) {
                for (const skin of skins) {
                    skin.collection = collection;
                    skin.rarity = rarity;
                    flatDB.push(skin);
                }
            }
        }

        populateDropdowns();
        setupRaritySlider();
        renderCards();
    } catch (err) {
        console.error('Failed to load database.json. Check network or file path.', err);
    }
}

/* ── RARITY SLIDER ───────────────────────────────────────────── */

const SLIDER_STOPS = [
    { value: '', label: 'All', color: '#8b9bb4' },
    { value: 'Consumer Grade', label: 'Consumer', color: 'rgb(176,195,217)' },
    { value: 'Industrial Grade', label: 'Industrial', color: 'rgb(94,152,217)' },
    { value: 'Mil-Spec Grade', label: 'Mil-Spec', color: 'rgb(75,105,255)' },
    { value: 'Restricted', label: 'Restricted', color: 'rgb(136,71,255)' },
    { value: 'Classified', label: 'Classified', color: 'rgb(211,44,230)' },
    { value: 'Covert', label: 'Covert', color: 'rgb(235,75,75)' },
    { value: 'Rare Special Item', label: 'Gold', color: 'rgb(255,215,0)' }
];

function setupRaritySlider() {
    const slider = document.getElementById('rarity-slider');
    const labelsEl = document.getElementById('rarity-labels');

    // Generate labels
    SLIDER_STOPS.forEach((stop, i) => {
        const span = document.createElement('span');
        span.className = 'rarity-label' + (i === 0 ? ' active' : '');
        span.textContent = stop.label;
        span.style.color = stop.color;
        span.style.left = `${6.25 + i * 12.5}%`;
        span.onclick = () => {
            slider.value = i;
            applyRaritySlider(i);
        };
        labelsEl.appendChild(span);
    });

    slider.addEventListener('input', () => applyRaritySlider(parseInt(slider.value)));
}

function applyRaritySlider(pos) {
    currentRarity = SLIDER_STOPS[pos].value;
    document.querySelectorAll('.rarity-label').forEach((lbl, i) => {
        lbl.classList.toggle('active', i === pos);
    });
    renderCards();
}

/* ── DROPDOWN SEARCH UI ──────────────────────────────────── */

function populateDropdowns() {
    const weaponsAndSkins = [...new Set(flatDB.flatMap(s => {
        const out = [s.weapon];
        if (s.full_name) out.push(s.full_name);
        return out;
    }).filter(Boolean))].sort();
    const collections = Object.keys(rawDB).sort();

    const toOptions = arr =>
        arr.map(v => `<div class="dropdown-item" data-value="${v}">${v}</div>`).join('');

    document.getElementById('dropdown-weapon').innerHTML = toOptions(weaponsAndSkins);
    document.getElementById('dropdown-collection').innerHTML = toOptions(collections);

    ['search-weapon', 'search-collection'].forEach(setupDropdown);
}

function setupDropdown(id) {
    const input = document.getElementById(id);
    const wrapper = input.closest('.custom-select');
    const list = wrapper.querySelector('.dropdown-list');
    const items = list.querySelectorAll('.dropdown-item');
    const clearBtn = wrapper.querySelector('.clear-search-btn');

    input.addEventListener('focus', () => list.style.display = 'block');

    input.addEventListener('input', () => {
        const q = input.value.toLowerCase();

        if (clearBtn) {
            clearBtn.style.display = q.length > 0 ? 'flex' : 'none';
        }

        items.forEach(i => {
            i.style.display = i.textContent.toLowerCase().includes(q) ? 'block' : 'none';
        });

        if (q === '') {
            renderCards();
        }
    });

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            list.style.display = 'none';
            clearFilters();
            renderCards();
        }
    });

    items.forEach(i => i.addEventListener('click', () => {
        const val = i.dataset.value;
        list.style.display = 'none';
        clearFilters(true);
        input.value = val;
        if (clearBtn) clearBtn.style.display = 'flex';
        renderCards();
    }));

    document.addEventListener('click', e => {
        if (!wrapper.contains(e.target)) list.style.display = 'none';
    });
}

/* ── FILTERING CONTROLS ──────────────────────────────────── */

function clearInput(id) {
    const input = document.getElementById(id);
    if (!input) return;
    input.value = '';

    const wrapper = input.closest('.custom-select');
    if (wrapper) {
        const btn = wrapper.querySelector('.clear-search-btn');
        if (btn) btn.style.display = 'none';
    }

    renderCards();
}

/**
 * Applies a top-level button filter (Weapon Type)
 */
function setFilter(type, value, btn) {
    if (type === 'genre') {
        currentGenre = value;
        document.querySelectorAll('.genre-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderCards();
    }
}

/**
 * Completely resets all dropdowns and button filters back to defaults
 */
function clearFilters(skipRender = false) {
    document.getElementById('search-weapon').value = '';
    document.getElementById('search-collection').value = '';
    document.querySelectorAll('.clear-search-btn').forEach(btn => btn.style.display = 'none');
    currentGenre = '';
    currentRarity = '';

    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.genre-btn').forEach(b => {
        if (b.textContent.includes('All Types')) b.classList.add('active');
    });

    // Reset rarity slider
    const slider = document.getElementById('rarity-slider');
    if (slider) slider.value = 0;
    document.querySelectorAll('.rarity-label').forEach((lbl, i) => {
        lbl.classList.toggle('active', i === 0);
    });

    if (!skipRender) renderCards();
}

/* ── UTILITIES ───────────────────────────────────────────── */

function getRarityClass(r) {
    if (!r) return '';
    const low = r.toLowerCase();
    if (low.includes('mil-spec')) return 'rarity-milspec';
    if (low.includes('special item')) return 'rarity-gold';
    return 'rarity-' + low.replace(/ grade/g, '').replace(/ /g, '-');
}

/* ── RENDERING ENGINE ────────────────────────────────────── */

function isCraftable(item) {
    const tierIdx = RARITY_TIERS.indexOf(item.rarity);
    if (tierIdx <= 0) return false; // Consumer Grade has no lower tier

    const prevRarity = RARITY_TIERS[tierIdx - 1];
    const ingredients = rawDB[item.collection]?.[prevRarity] ?? [];
    return ingredients.length > 0;
}

/**
 * Constructs the DOM element for a single skin card
 */
function buildCard(item, { modal = false, target = false, chance = null, isIngredient = false, isOutcome = false } = {}) {
    const card = document.createElement('div');
    card.className = `card ${getRarityClass(item.rarity)}`;
    if (isOutcome) card.classList.add('outcome-card');
    card.dataset.id = item.id;

    const craftable = isCraftable(item);

    if (modal) {
        if (target) card.classList.add('is-target');
    } else {
        if (craftable) {
            card.onclick = () => openTradeUp(item.id);
        } else {
            card.classList.add('not-craftable');
            card.title = "Not Craftable";
        }
    }

    const name = item.full_name || item.name;

    // Generate optional badges if data exists
    const floatBadge = item.min_float != null
        ? `<div class="float-badge">${item.min_float.toFixed(2)}-${item.max_float.toFixed(2)}</div>`
        : '';

    const chanceBadge = chance !== null
        ? `<div class="chance-badge">${chance}%</div>`
        : '';

    const uncraftableBadge = (!craftable && !modal)
        ? `<div class="uncraftable-badge" title="Not Craftable">
             <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
               <circle cx="12" cy="12" r="10"></circle>
               <line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line>
             </svg>
           </div>`
        : '';

    let extraHTML = '';
    if (isIngredient) {
        const minF = item.min_float != null ? item.min_float : 0;
        const maxF = item.max_float != null ? item.max_float : 1;

        const availConds = getAvailableConditions(minF, maxF);
        let condItemsHTML = '';
        availConds.forEach(c => {
            condItemsHTML += `<div class="dropdown-item" data-value="${c.name}" onclick="selectCondOption(this, ${minF}, ${maxF})">${c.name}</div>`;
        });

        let defaultFloat = maxF;
        let defaultCond = '';
        if (availConds.length) {
            defaultFloat = Math.min(maxF, availConds[0].max);
            defaultFloat = Math.max(minF, defaultFloat);
            defaultCond = availConds[0].name;
        }

        extraHTML = `
        <div class="ingredient-inputs" onclick="event.stopPropagation()">
            <div class="qty-control">
                <button class="qty-btn" onclick="changeQty(this, -1)">-</button>
                <input type="number" min="0" max="10" placeholder="Qty" value="0" class="ingredient-qty" oninput="updateSimulation()">
                <button class="qty-btn" onclick="changeQty(this, 1)">+</button>
            </div>
            <div class="float-control-group">
                <div class="cond-dropdown">
                    <button class="cond-dropdown-toggle" onclick="toggleCondDropdown(this)">${defaultCond}</button>
                    <div class="dropdown-list">${condItemsHTML}</div>
                </div>
                <input type="number" step="0.0001" placeholder="Float" value="${defaultFloat.toFixed(4)}" class="ingredient-float" 
                       data-min="${minF}" data-max="${maxF}" 
                       onblur="clampFloat(this)" onchange="clampFloat(this)" oninput="updateSimulation()">
            </div>
        </div>`;
    } else if (isOutcome) {
        extraHTML = `<div class="outcome-stat"></div>`;
    }

    card.innerHTML = `
    <div class="img-container">
        <img src="${item.image}" alt="${name}" loading="lazy">
        ${floatBadge}${chanceBadge}${uncraftableBadge}
    </div>
    <div class="card-name">${name}</div>
    ${extraHTML}`;

    return card;
}

/**
 * Evaluates all active filters, groups remaining skins by collection
 * injects the responsive UI sections, and handles empty states
 */
function renderCards() {
    const weaponQ = document.getElementById('search-weapon').value.toLowerCase();
    const collectionQ = document.getElementById('search-collection').value;

    // 1. Filter Pass
    const results = flatDB.filter(item => {
        if (currentRarity && item.rarity !== currentRarity) return false;
        if (collectionQ && item.collection !== collectionQ) return false;
        if (weaponQ) {
            const fName = (item.full_name || item.name || '').toLowerCase();
            const wName = (item.weapon || '').toLowerCase();
            if (!fName.includes(weaponQ) && !wName.includes(weaponQ)) {
                return false;
            }
        }

        if (currentGenre) {
            const hay = `${item.weapon_type || ''} ${item.weapon || ''}`.toLowerCase();
            if (!hay.includes(currentGenre.toLowerCase())) return false;
        }
        return true;
    });

    // 2. Grouping Pass
    const grouped = {};
    for (const item of results) {
        (grouped[item.collection] ??= []).push(item);
    }

    const container = document.getElementById('collections-container');
    const noResultsMsg = document.getElementById('no-results-msg');
    container.innerHTML = '';

    // Handle empty state
    if (!Object.keys(grouped).length) {
        noResultsMsg.style.display = 'flex';
        return;
    }

    noResultsMsg.style.display = 'none';

    // 3. Rendering Pass
    for (const colName of Object.keys(grouped).sort()) {
        const items = grouped[colName];
        const section = document.createElement('div');

        // Assign layout class based on content density to affect CSS flex logic
        const sizeClass = items.length <= 3 ? 'col-small' : 'col-large';
        section.className = `collection-section ${sizeClass}`;
        section.innerHTML = `<h2 class="collection-header">${colName}</h2>`;

        const grid = document.createElement('div');
        grid.className = 'grid';

        // Sort skins within this collection by rarity before rendering
        items
            .sort((a, b) => RARITY_TIERS.indexOf(b.rarity) - RARITY_TIERS.indexOf(a.rarity))
            .forEach(item => grid.appendChild(buildCard(item)));

        section.appendChild(grid);
        container.appendChild(section);
    }
}

/* ── TRADE-UP MODAL ENGINE ───────────────────────────────── */

function openTradeUp(id) {
    const target = flatDB.find(s => String(s.id) === String(id));
    if (!target) return;

    if (!isCraftable(target)) return; // Disallow trade-ups if not craftable

    windowActiveMaxItems = (target.rarity === 'Rare Special Item') ? 5 : 10;

    const tierIdx = RARITY_TIERS.indexOf(target.rarity);
    const prevRarity = RARITY_TIERS[tierIdx - 1];
    const ingredients = rawDB[target.collection]?.[prevRarity] ?? [];
    const outcomes = rawDB[target.collection]?.[target.rarity] ?? [];

    const chance = outcomes.length ? (100 / outcomes.length).toFixed(2) : 0;

    // Display the modal
    document.getElementById('overlay').style.display = 'block';
    document.getElementById('path-panel').style.display = 'flex';

    const modalTitle = document.querySelector('.modal-title');
    if (modalTitle) modalTitle.innerHTML = `Trade-Up Simulation<br><span style="font-size: 0.75em; color: var(--text-muted);">${target.collection}</span>`;

    const inputsEl = document.getElementById('inputs-list');
    const outcomesEl = document.getElementById('outcomes-list');
    inputsEl.innerHTML = '';
    outcomesEl.innerHTML = '';

    // Reset simulation summary
    const simSummary = document.getElementById('sim-summary');
    if (simSummary) simSummary.innerHTML = `Avg Float: 0.0000 &nbsp;|&nbsp; Total Qty: 0/10`;

    // Render the input skins required
    for (const i of ingredients) {
        inputsEl.appendChild(buildCard({ ...i, rarity: prevRarity }, { modal: true, isIngredient: true }));
    }

    // Render the resultant skin possibilities
    for (const o of outcomes) {
        outcomesEl.appendChild(
            buildCard(
                { ...o, rarity: target.rarity },
                { modal: true, target: String(o.id) === String(target.id), chance, isOutcome: true }
            )
        );
    }

    updateSimulation();
}

function toggleCondDropdown(btn) {
    const list = btn.parentElement.querySelector('.dropdown-list');
    const isOpen = list.style.display === 'block';
    // Close all open cond dropdowns first
    document.querySelectorAll('.cond-dropdown .dropdown-list').forEach(l => l.style.display = 'none');
    if (!isOpen) list.style.display = 'block';
}

function selectCondOption(item, minF, maxF) {
    const val = item.dataset.value;
    const cond = CONDITIONS.find(c => c.name === val);
    const dropdown = item.closest('.cond-dropdown');
    const toggle = dropdown.querySelector('.cond-dropdown-toggle');
    const list = dropdown.querySelector('.dropdown-list');
    const floatInput = dropdown.parentElement.querySelector('.ingredient-float');

    toggle.textContent = val;
    list.style.display = 'none';

    if (cond && floatInput) {
        let targetFloat = Math.min(maxF, cond.max);
        targetFloat = Math.max(minF, targetFloat);
        floatInput.value = targetFloat.toFixed(4);
        updateSimulation();
    }
}

function changeQty(btn, delta) {
    const input = btn.parentElement.querySelector('.ingredient-qty');
    if (!input) return;
    let val = parseInt(input.value) || 0;
    val += delta;
    if (val < 0) val = 0;
    if (val > windowActiveMaxItems) val = windowActiveMaxItems;
    input.value = val;
    updateSimulation(); // Handle total capping
}

function clampFloat(input) {
    let val = parseFloat(input.value);
    if (isNaN(val)) return;
    const minF = parseFloat(input.dataset.min);
    const maxF = parseFloat(input.dataset.max);
    if (!isNaN(minF) && val < minF) val = minF;
    if (!isNaN(maxF) && val > maxF) val = maxF;
    input.value = val.toFixed(4);

    const toggle = input.parentElement.querySelector('.cond-dropdown-toggle');
    if (toggle) {
        toggle.textContent = getCondition(val);
    }
    updateSimulation();
}

/**
 * Recalculates float outcomes based on user inputs in the modal UI
 */
function updateSimulation() {
    const qtyInputs = document.querySelectorAll('.ingredient-qty');
    const floatInputs = document.querySelectorAll('.ingredient-float');

    let totalQty = 0;
    let sumAdjustedFloat = 0;

    for (let i = 0; i < qtyInputs.length; i++) {
        let qty = parseInt(qtyInputs[i].value) || 0;
        if (qty < 0) qty = 0;

        if (totalQty + qty > windowActiveMaxItems) {
            qty = windowActiveMaxItems - totalQty;
            qtyInputs[i].value = qty;
        }

        if (qty > 0) {
            let f_val = parseFloat(floatInputs[i].value);
            const minF = parseFloat(floatInputs[i].dataset.min);
            const maxF = parseFloat(floatInputs[i].dataset.max);

            if (isNaN(f_val)) f_val = !isNaN(minF) ? minF : 0;
            if (!isNaN(minF) && f_val < minF) f_val = minF;
            if (!isNaN(maxF) && f_val > maxF) f_val = maxF;

            totalQty += qty;

            let diff = maxF - minF;
            let adjustedFloat = diff > 0.000001 ? (f_val - minF) / diff : 0;
            sumAdjustedFloat += qty * adjustedFloat;
        } else {
            qtyInputs[i].value = 0;
        }
    }

    const simSummary = document.getElementById('sim-summary');
    if (totalQty === 0) {
        if (simSummary) simSummary.innerHTML = `Avg Adj Float: 0.0000 &nbsp;|&nbsp; Total Qty: 0/${windowActiveMaxItems}`;
        document.querySelectorAll('.outcome-stat').forEach(el => el.innerHTML = '');
        return;
    }

    const avgAdjustedFloat = sumAdjustedFloat / totalQty;

    if (simSummary) {
        simSummary.innerHTML = `Avg Adj Float: ${avgAdjustedFloat.toFixed(4)} &nbsp;|&nbsp; Total Qty: <span>${totalQty}/${windowActiveMaxItems}</span>`;
    }

    document.querySelectorAll('.outcome-card').forEach(card => {
        const id = card.dataset.id;
        const skin = flatDB.find(s => String(s.id) === String(id));
        if (skin && skin.min_float != null && skin.max_float != null) {
            const outFloat = skin.min_float + (skin.max_float - skin.min_float) * avgAdjustedFloat;
            const statEl = card.querySelector('.outcome-stat');
            if (statEl) {
                const lbl = getConditionLabel(outFloat);
                statEl.innerHTML = `<div class="outcome-label">${lbl}</div><div class="outcome-float">${outFloat.toFixed(4)}</div>`;
            }
        }
    });
}

/**
 * Closes the active trade-up modal panel
 */
function closePanel() {
    document.getElementById('overlay').style.display = 'none';
    document.getElementById('path-panel').style.display = 'none';
}

/* ── INIT LAUNCH ─────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', initApp);
