/**
 * HUD and menu chrome. The menus are keyboard-first lists, like the native
 * build (W/S, Enter, digits 1-9, Esc), with mouse hover/click as a convenience.
 */
import { RECIPES, MODULES, RESOURCE_BY_ID, TUNING, LAYOUT } from './gamedata.js';
import { fmt } from './util.js';

const PAGE_TITLES = {
  pause: ['FLIGHT DECK', 'PAUSED'],
  dock: ['PORT HAVEN · DOCKING BAY 3', 'STATION SERVICES'],
  market: ['PORT HAVEN · COMMODITY MARKET', 'SELL CARGO'],
  refinery: ['PORT HAVEN · REFINERY', 'PROCESSING LINE'],
  construction: ['PORT HAVEN · ORBITAL CONSTRUCTION', 'BERTHS A / B / C'],
};

const PAGE_KICKERS = {
  pause: 'CAREER',
  dock: 'PORT HAVEN',
  market: 'TRADE TERMINAL',
  refinery: 'ORE PROCESSING',
  construction: 'BUILD CONSOLE',
};

export class UI {
  constructor(game) {
    this.game = game;
    this.page = null;
    this.entries = [];
    this.selection = 0;
    this.toastTimer = 0;
    this.hudTimer = 0;
    this.mode = 'menu';
    this.lastMode = null;
    this.lastHoldKey = '';

    const $ = (id) => document.getElementById(id);
    this.el = {
      hud: $('hud'),
      title: $('title'),
      titleList: $('title-list'),
      titleSave: $('title-save'),
      menu: $('menu'),
      menuList: $('menu-list'),
      menuTitle: $('menu-title'),
      menuKicker: $('menu-kicker'),
      menuDetail: $('menu-detail'),
      menuFoot: $('menu-foot'),
      locMain: $('loc-main'),
      locSub: $('loc-sub'),
      hudMode: $('hud-mode'),
      clock: $('hud-clock'),
      credits: $('hud-credits'),
      demand: $('hud-demand'),
      tier: $('hud-tier'),
      tierHint: $('hud-tier-hint'),
      holdCount: $('hud-hold-count'),
      holdBar: $('hud-hold-bar'),
      holdVol: $('hud-hold-vol'),
      holdList: $('hud-hold-list'),
      speed: $('hud-speed'),
      energyBar: $('hud-energy-bar'),
      energyPct: $('hud-energy-pct'),
      target: $('hud-target'),
      targetDetail: $('hud-target-detail'),
      jobs: $('hud-jobs'),
      prompt: $('hud-prompt'),
      toast: $('hud-toast'),
      reticle: $('hud-reticle'),
      legend: $('hud-legend'),
      pointerHint: $('pointer-hint'),
      probe: $('probe'),
    };

    this.bindPointer();
  }

  // -------------------------------------------------------------------------
  // menus
  // -------------------------------------------------------------------------
  // A phone has no keyboard and no hover, so the lists are driven by pointerdown:
  // one press selects the row and activates it. That is also correct for a mouse
  // (press a row, it acts) and it fires before any synthetic click, so the same
  // tap can never activate twice.
  bindPointer() {
    const attach = (list) => {
      list.addEventListener('pointerover', (event) => {
        if (event.pointerType === 'touch') return;
        const li = event.target.closest('li[data-index]');
        if (!li) return;
        this.selection = Number(li.dataset.index);
        this.paint();
      });
      list.addEventListener('pointerdown', (event) => {
        const li = event.target.closest('li[data-index]');
        if (!li) return;
        event.preventDefault();
        this.selection = Number(li.dataset.index);
        this.activate();
      });
      // Stop the browser's own click after the press, and long-press menus.
      list.addEventListener('click', (event) => event.preventDefault());
      list.addEventListener('contextmenu', (event) => event.preventDefault());
    };
    attach(this.el.menuList);
    attach(this.el.titleList);
  }

  open(page) {
    this.page = page;
    this.selection = 0;
    this.refresh();
    if (page === 'title') {
      this.el.title.classList.remove('hidden');
      this.el.menu.classList.add('hidden');
      this.el.hud.classList.add('hidden');
      const date = this.game.readSaveDate();
      this.el.titleSave.textContent = date
        ? `Last career saved ${date.replace('T', ' ').slice(0, 19)}`
        : 'No career on file — start a new one';
    } else {
      this.el.title.classList.add('hidden');
      this.el.menu.classList.remove('hidden');
      const [kicker, title] = PAGE_TITLES[page] || ['PORT HAVEN', page];
      this.el.menuKicker.textContent = PAGE_KICKERS[page] || kicker;
      this.el.menuTitle.textContent = title;
      this.el.menuFoot.innerHTML = this.footFor(page);
    }
  }

  footFor(page) {
    if (page === 'market' || page === 'refinery' || page === 'construction') {
      return '<span><b>W/S</b> select</span><span><b>ENTER</b> confirm</span><span><b>ESC</b> back to dock</span><span><b>1-9</b> quick select</span>';
    }
    if (page === 'pause') {
      return '<span><b>W/S</b> select</span><span><b>ENTER</b> confirm</span><span><b>ESC</b> resume</span>';
    }
    return '<span><b>W/S</b> select</span><span><b>ENTER</b> confirm</span><span><b>ESC</b> close</span>';
  }

  close() {
    this.page = null;
    this.el.menu.classList.add('hidden');
    this.el.title.classList.add('hidden');
    this.el.hud.classList.remove('hidden');
  }

  refresh() {
    if (!this.page) return;
    this.entries = this.buildEntries(this.page);
    this.selection = Math.min(this.selection, Math.max(0, this.entries.length - 1));
    if (this.page === 'title' && this.entries[this.selection]?.disabled) {
      const firstEnabled = this.entries.findIndex((e) => !e.disabled);
      if (firstEnabled >= 0) this.selection = firstEnabled;
    }
    this.paint();
  }

  buildEntries(page) {
    const { state } = this.game;
    const entries = [];
    if (page === 'title') {
      const hasSave = this.game.hasSave();
      entries.push({
        label: 'CONTINUE CAREER',
        detail: hasSave ? 'saved career' : 'no save',
        action: 'continue',
        disabled: !hasSave,
      });
      entries.push({ label: 'NEW CAREER', detail: '800 credits · leased craft', action: 'new' });
      entries.push({ label: 'QUIT', detail: 'close the tab', action: 'quit' });
      return entries;
    }

    if (page === 'pause') {
      entries.push({ label: 'RESUME FLIGHT', detail: '', action: 'resume' });
      entries.push({ label: 'SAVE GAME', detail: 'localStorage slot 0', action: 'save' });
      entries.push({
        label: 'LOAD GAME',
        detail: this.game.hasSave() ? 'restore saved career' : 'no save',
        action: 'load',
        disabled: !this.game.hasSave(),
      });
      entries.push({ label: 'RETURN TO MAIN MENU', detail: '', action: 'mainmenu' });
      return entries;
    }

    if (page === 'dock') {
      entries.push({ label: 'COMMODITY MARKET', detail: 'sell ore and goods', action: 'market' });
      entries.push({ label: 'REFINERY', detail: `${state.activeJobs().length} job(s) running`, action: 'refinery' });
      entries.push({
        label: 'CONSTRUCTION',
        detail: `${state.modules.length} / 3 berths online`,
        action: 'construction',
      });
      entries.push({ label: 'UNDOCK', detail: 'return to the ship', action: 'undock' });
      entries.push({ label: 'SAVE GAME', detail: 'localStorage slot 0', action: 'save' });
      return entries;
    }

    if (page === 'market') {
      const cargo = state.sortedCargo();
      entries.push({
        label: 'SELL ENTIRE HOLD',
        detail: cargo.length ? `${cargo.length} line(s)` : 'hold empty',
        action: 'sellAll',
        disabled: cargo.length === 0,
      });
      for (const item of cargo) {
        const unit = state.price(item.id);
        const index = state.indexOf(item.id);
        entries.push({
          label: item.def.display.toUpperCase(),
          detail: `${String(item.amount).padStart(3)} @ ${unit.toFixed(1)} = ${(unit * item.amount).toFixed(1)} cr   idx ${index.toFixed(2)}`,
          action: 'sell',
          resourceId: item.id,
          note: `${item.def.display} · ${item.def.category} · ${item.amount} units · ${(item.amount * item.def.volume).toFixed(1)} m³ · base ${item.def.price.toFixed(1)} cr`,
        });
      }
      entries.push({ label: 'BACK', detail: 'dock services', action: 'back' });
      return entries;
    }

    if (page === 'refinery') {
      for (const recipe of RECIPES) {
        const check = state.canRefine(recipe.id);
        const inputs = recipe.inputs
          .map((i) => `${i.amount} ${RESOURCE_BY_ID[i.id].display}`)
          .join(' + ');
        const seconds = recipe.seconds / state.refineMultiplier();
        entries.push({
          label: recipe.display.toUpperCase(),
          detail: `${inputs} → ${recipe.output_amount} ${RESOURCE_BY_ID[recipe.output].display}   ${seconds.toFixed(0)}s`,
          action: 'refine',
          recipeId: recipe.id,
          disabled: !check.ok,
          note: check.ok
            ? `${inputs} → ${recipe.output_amount} × ${RESOURCE_BY_ID[recipe.output].display} in ${seconds.toFixed(1)} s (${state.refineMultiplier().toFixed(2)}× line speed). Output volume ${((RESOURCE_BY_ID[recipe.output].volume) * recipe.output_amount).toFixed(1)} m³.`
            : check.error,
        });
      }
      entries.push({ label: 'BACK', detail: 'dock services', action: 'back' });
      return entries;
    }

    if (page === 'construction') {
      for (const mod of MODULES) {
        const built = state.countModules(mod.id);
        const afford = state.credits >= mod.cost;
        entries.push({
          label: mod.display.toUpperCase(),
          detail: `${mod.cost} cr   built ${built}   ${afford ? '' : 'insufficient credits'}`,
          action: 'buy',
          moduleId: mod.id,
          disabled: !afford,
          note: `${mod.description} Footprint ${(mod.extent[1] / 100).toFixed(1)} × ${(mod.extent[2] / 100).toFixed(1)} m on a 2 m grid; berths hold one module per 14.4 m face.`,
        });
      }
      entries.push({ label: 'BACK', detail: 'dock services', action: 'back' });
      return entries;
    }
    return entries;
  }

  paint() {
    const list = this.page === 'title' ? this.el.titleList : this.el.menuList;
    list.innerHTML = '';
    this.entries.forEach((entry, i) => {
      const li = document.createElement('li');
      li.dataset.index = String(i);
      li.className = `${i === this.selection ? 'selected' : ''} ${entry.disabled ? 'disabled' : ''}`.trim();
      li.innerHTML = `<span class="idx">${i + 1}</span><span class="entry-label">${escapeHtml(entry.label)}</span><span class="detail">${escapeHtml(entry.detail || '')}</span>`;
      list.appendChild(li);
    });

    if (this.el.menuDetail && this.page !== 'title') {
      const entry = this.entries[this.selection];
      if (!entry) {
        this.el.menuDetail.textContent = '';
      } else if (entry.disabled) {
        this.el.menuDetail.innerHTML = `<b>UNAVAILABLE</b> — ${escapeHtml(this.disabledReason(entry))}`;
      } else {
        this.el.menuDetail.innerHTML = entry.note ? escapeHtml(entry.note) : '';
      }
    }
  }

  disabledReason(entry) {
    if (entry.action === 'sellAll') return 'the hold is empty';
    if (entry.action === 'load' || entry.action === 'continue') return 'no career has been saved yet';
    if (entry.action === 'refine') {
      return entry.note || 'missing inputs or cargo space';
    }
    if (entry.action === 'buy') return 'not enough credits for this module';
    return 'not available';
  }

  move(delta) {
    if (!this.page || !this.entries.length) return;
    this.selection = (this.selection + delta + this.entries.length) % this.entries.length;
    this.paint();
  }

  activate(index = null) {
    if (!this.page) return;
    if (index !== null) this.selection = index;
    const entry = this.entries[this.selection];
    if (!entry || entry.disabled) {
      if (entry) this.game.toast(this.disabledReason(entry));
      return;
    }
    this.game.menuAction(entry.action, entry);
  }

  back() {
    if (!this.page) return false;
    if (this.page === 'market' || this.page === 'refinery' || this.page === 'construction') {
      this.open('dock');
      return true;
    }
    if (this.page === 'pause' || this.page === 'dock') {
      this.game.closeMenu();
      return true;
    }
    return true;
  }

  /** Returns true when the key was consumed by a menu. */
  handleKey(key) {
    if (!this.page) return false;
    if (/^[1-9]$/.test(key)) {
      const index = Number(key) - 1;
      if (index < this.entries.length) this.activate(index);
      return true;
    }
    if (key === 'ArrowUp' || key === 'w' || key === 'W') {
      this.move(-1);
      return true;
    }
    if (key === 'ArrowDown' || key === 's' || key === 'S') {
      this.move(1);
      return true;
    }
    if (key === 'Enter' || key === 'e' || key === 'E' || key === ' ') {
      this.activate();
      return true;
    }
    if (key === 'Escape' || key === 'q' || key === 'Q') {
      this.back();
      return true;
    }
    return true;
  }

  // -------------------------------------------------------------------------
  // HUD
  // -------------------------------------------------------------------------
  setMode(mode) {
    if (mode === this.lastMode) return;
    this.lastMode = mode;
    this.mode = mode;
    this.el.hud.classList.add('hidden');
    if (mode === 'menu') {
      return;
    }
    this.el.hud.classList.remove('hidden');
    if (mode === 'build') {
      this.el.locMain.textContent = 'ORBITAL CONSTRUCTION';
      this.el.locSub.textContent = 'BERTH PLANE X 4200 · GRID 200';
      this.el.hudMode.textContent = 'BUILD';
      this.el.legend.innerHTML =
        '<span><b>MOUSE</b> aim ghost</span><span><b>F / ENTER</b> build</span><span><b>Q / ESC</b> cancel</span>';
      this.el.reticle.classList.add('hidden');
      return;
    }
    if (mode === 'station') {
      this.el.locMain.textContent = 'PORT HAVEN';
      this.el.locSub.textContent = 'HAB DECK · DOCKING BAY 3';
      this.el.hudMode.textContent = 'ON FOOT';
      this.el.legend.innerHTML =
        '<span><b>WASD</b> walk</span><span><b>MOUSE</b> look</span><span><b>F</b> interact</span><span><b>V</b> return to ship</span><span><b>TAB</b> station menu</span>';
      this.el.reticle.classList.remove('hidden');
    } else {
      this.el.locMain.textContent = 'THE BELT';
      this.el.locSub.textContent = 'PORT HAVEN · APPROACH LANE';
      this.el.hudMode.textContent = 'FLIGHT';
      this.el.legend.innerHTML =
        '<span><b>W/S</b> throttle</span><span><b>A/D</b> strafe</span><span><b>SPACE/CTRL</b> lift</span><span><b>Q/E</b> roll</span><span><b>SHIFT</b> boost</span><span><b>MOUSE</b> pitch/yaw</span><span><b>Y</b> camera</span><span><b>LMB</b> mine</span><span><b>F</b> dock</span><span><b>TAB</b> menu</span>';
      this.el.reticle.classList.remove('hidden');
    }
  }

  toast(text, seconds = 3.4) {
    if (!text) return;
    this.el.toast.textContent = String(text).toUpperCase();
    this.el.toast.classList.add('show');
    this.toastTimer = seconds;
  }

  update(dt) {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.el.toast.classList.remove('show');
    }
    if (!this.el.hud.classList.contains('hidden')) {
      this.hudTimer -= dt;
      if (this.hudTimer <= 0) {
        this.hudTimer = 0.1;
        this.renderHud();
      }
    }
  }

  renderHud() {
    const { state, ship } = this.game;
    if (!state) return;
    this.el.credits.textContent = fmt(Math.floor(state.credits));
    this.el.demand.textContent = `+${Math.round(state.moduleDemandBonus() * 100)}%`;
    const tier = state.tier();
    this.el.tier.textContent = tier.name;
    this.el.tierHint.textContent = `${tier.hint} · ${state.modules.length} module(s) online`;

    const used = state.usedVolume();
    const cap = TUNING.cargoCapacity;
    const pct = Math.min(100, (used / cap) * 100);
    this.el.holdBar.style.width = `${pct.toFixed(1)}%`;
    this.el.holdVol.textContent = `${used.toFixed(1)} / ${cap.toFixed(0)} m³`;
    this.el.holdCount.textContent = `${Math.round(pct)}%`;

    const cargo = state.sortedCargo();
    const top = cargo.slice(0, 5);
    const key = top.map((c) => `${c.id}:${c.amount}`).join('|') + `:${cargo.length > 5 ? 'more' : ''}`;
    if (key !== this.lastHoldKey) {
      this.lastHoldKey = key;
      this.el.holdList.innerHTML = cargo.length
        ? top
            .map(
              (c) =>
                `<li><span>${escapeHtml(c.def.display)}</span><span class="qty">${c.amount}</span></li>`,
            )
            .join('') +
          (cargo.length > 5 ? `<li class="empty">+${cargo.length - 5} more commodity lines</li>` : '')
        : '<li class="empty">empty — hold open to vacuum</li>';
    }

    const speed = ship.velocity.length();
    this.el.speed.textContent = `${Math.round(speed)} m/s${ship.boostActive ? ' · BOOST' : ''}`;
    const energy = (ship.energy / TUNING.maxEnergy) * 100;
    this.el.energyBar.style.width = `${energy.toFixed(1)}%`;
    this.el.energyBar.classList.toggle('low', energy < 25);
    this.el.energyPct.textContent = `${Math.round(energy)}%`;

    const target = ship.targetInfo;
    if (target) {
      this.el.target.textContent = `${target.label.toUpperCase()} ASTEROID`;
      this.el.targetDetail.textContent = target.depleted
        ? `${target.id} · DEPLETED`
        : `${target.id} · richness ${Math.round(target.fraction * 100)}% · ${target.distance.toFixed(0)} m · ${RESOURCE_BY_ID[target.dominant].display}`;
    } else {
      this.el.target.textContent = 'none';
      this.el.targetDetail.textContent = ship.miningActive ? 'beam sweeping' : 'centre the reticle on a rock';
    }

    const jobs = state.activeJobs();
    if (jobs.length) {
      this.el.jobs.innerHTML = jobs
        .map((job) => {
          const recipe = RECIPES.find((r) => r.id === job.recipeId);
          const pctDone = Math.round(state.jobProgress(job) * 100);
          return `<div class="job-row"><span>${escapeHtml(recipe ? recipe.display : job.recipeId)}</span><span class="pct">${pctDone}%</span></div>`;
        })
        .join('');
    } else {
      this.el.jobs.innerHTML = '<div class="job-row"><span>REFINERY IDLE</span><span class="pct">—</span></div>';
    }

    if (this.mode === 'build') {
      this.el.locMain.textContent = 'ORBITAL CONSTRUCTION';
      this.el.locSub.textContent = `BERTH ${this.game.buildCheck?.berth?.id?.replace('SITE_', '') || '—'} · ${this.game.buildCheck?.reason || 'aim at a berth'}`;
    } else if (this.mode === 'station') {
      this.el.locMain.textContent = 'PORT HAVEN';
      this.el.locSub.textContent = 'HAB DECK · DOCKING BAY 3';
    } else {
      const dist = ship.dockDistance();
      const beltDist = Math.hypot(
        ship.position.x - LAYOUT.beltCenter[0],
        ship.position.y - LAYOUT.beltCenter[1],
        ship.position.z - LAYOUT.beltCenter[2],
      );
      if (dist < 400) {
        this.el.locMain.textContent = 'PORT HAVEN APPROACH';
        this.el.locSub.textContent = `DOCK POINT ${dist.toFixed(0)} m · CLAMP RADIUS ${LAYOUT.dockRadius} m`;
      } else if (beltDist < LAYOUT.beltRadius * 1.3) {
        this.el.locMain.textContent = 'THE BELT';
        this.el.locSub.textContent = `54 CONTACTS · ${dist.toFixed(0)} m FROM PORT HAVEN`;
      } else {
        this.el.locMain.textContent = 'ASTERION SYSTEM';
        this.el.locSub.textContent = `PORT HAVEN ${dist.toFixed(0)} m`;
      }
    }

    const prompt = this.game.getPrompt();
    this.el.prompt.textContent = prompt || '';
    const mins = Math.floor(state.time / 60);
    const secs = Math.floor(state.time % 60);
    this.el.clock.textContent = `T+${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  setPointerHint(show) {
    // "click to capture the mouse" is meaningless on a phone; a drag looks.
    if (document.body.classList.contains('touch')) show = false;
    this.el.pointerHint.classList.toggle('hidden', !show);
  }

  probe(text) {
    this.el.probe.textContent = text;
  }
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
