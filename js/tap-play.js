// Use the existing aiming line, power bar and shot physics. A switch replaces
// the two edges of a hold with two separate selections in the live shot.
(function (BB) {
    'use strict';
    function install() {
        const menus = window.classicChoice;
        // The original control hint belongs to the title between shots.
        const hint = document.querySelector('.hint');
        const menu = document.getElementById('start-screen');
        const court = document.getElementById('ui-layer');
        const bar = document.getElementById('power-container');
        const pauseButton = document.getElementById('pause-button');
        const label = role => window.NarbeSwitchInput?.label?.(role) || (role === 'scan' ? 'Space' : 'Enter');
        function enabled() {
            const prefs = NarbeScanManager.getSettings();
            return prefs.selectionActivation === 'press' || prefs.longPressShortcuts === false;
        }
        let live = false, pointer = false, pending = false, away = false, revision = 0;
        const active = () => live && (gameState === 'AIMING' || gameState === 'CHARGING');
        const switchShot = () => active() && !pointer;
        const aimPause = window.NarbeAimPause?.create(pauseButton, text => audio.speak(text), instructions);
        const incremental = () => window.NarbeShot?.incremental();
        const powerCycle = window.NarbeShot?.cycle();
        let focused, scanState, readout;
        function adjust(delta) {
            if (gameState === 'AIMING') {
                // Twenty steps across the court. Integer ticks keep dead center exact.
                const tick = Math.max(-10, Math.min(10, Math.round(aimAngle * 10) + delta));
                aimAngle = tick / 10;
                if (!tick && GameSettings.aimAssist) audio.playDing();
                return tick ? Math.abs(tick * 3) + ' degrees ' + (tick < 0 ? 'left' : 'right') : 'Center';
            }
            // Even a half-court target spans five percent. With assistance, put
            // the nearest tick exactly at the center of that shot's green band.
            const tick = Math.max(0, Math.min(20, Math.round(chargePower / 5) + delta));
            chargePower = GameSettings.aimAssist && tick === Math.round(sweet.center / 5) ? sweet.center : tick * 5;
            const onTarget = GameSettings.aimAssist && Math.abs(chargePower - sweet.center) <= sweet.half;
            return Math.round(chargePower) + '% power' + (onTarget ? ' in the sweet spot' : '');
        }
        const controls = window.NarbeShot?.create({
            active: switchShot,
            label: () => gameState === 'AIMING' ? 'Charge' : 'Shoot',
            pause: () => MenuManager.pause(),
            speak: text => audio.speak(text),
            directions: () => gameState === 'AIMING' ? ['Aim left', 'Aim right'] : ['Less power', 'More power'],
            adjust,
            highlight(item, state, value) {
                focused = item;
                scanState = state;
                readout = value;
                instructions();
            }
        });
        function menuActive() {
            return enabled() && (gameState === 'MENU' || gameState === 'PAUSED') &&
                !!MenuManager.currentMenu?.getClientRects().length;
        }
        function identity() {
            if (active()) return [revision, gameState, pointer, aimPause?.highlighted].join(':');
            const state = menus.getState();
            return [gameState, MenuManager.currentMenu?.id, state?.id, state?.parked,
                round, horse?.shooter, horse?.phase].join(':');
        }
        function clearInput() {
            clearTimeout(Input.enterLongPressTimer);
            clearTimeout(Input.spaceLongPressTimer);
            Input.enterLongPressTimer = Input.spaceLongPressTimer = null;
            Input.stopBackwardScan();
            Input.enterPressed = Input.spacePressed = Input.mouseDown = Input.touchActive = false;
            Input.longPressTriggered = Input.isCharging = aimActive = false;
        }
        function instructions() {
            const host = switchShot() ? court : menu;
            if (hint.parentElement !== host) host.insertBefore(hint, null);
            const pause = host === court && (focused?.id === 'pause' || !!aimPause?.highlighted);
            pauseButton.dataset.scanPause = String(pause);
            if (host === menu) {
                hint.textContent = (NarbeScanManager.getSettings().autoScan ? 'Auto Scan' : label('scan') + ' to scan') + ' · ' + label('select') + ' to select';
                return;
            }
            const aiming = gameState === 'AIMING';
            const auto = NarbeScanManager.getSettings().autoScan;
            const select = label('select'), scan = label('scan');
            if (incremental()) {
                const action = focused?.label || (aiming ? 'Charge' : 'Shoot');
                const help = auto ? (scanState?.braked ? scan + ' resumes scanning' : '') :
                    scan + (!focused || focused.id === 'action' ?
                        (aiming ? ' scans aim and Pause' : ' scans power and Pause') : ' scans');
                hint.textContent = scanState?.parked ? 'Parked · ' + select + ' to resume' :
                    auto && scanState?.index < 0 ? 'Waiting for the next choice' :
                    [action, readout, help, select + ' selects'].filter(Boolean).join(' · ');
            } else if (pause) {
                hint.textContent = select + ' to pause' + (aimPause?.highlighted ? '' : ' · ' + scan + ' to return');
            } else {
                const action = select + (aiming ? ' locks aim and charges' : ' shoots');
                hint.textContent = auto ? action + (aiming ? ' · Pause lights up at the edge' : '') :
                    scan + ' highlights Pause · ' + action;
            }
        }
        function end() {
            aimPause?.reset();
            controls?.reset();
            if (live) {
                clearInput();
                bar.style.display = 'none';
            }
            revision++;
            live = pointer = pending = false;
            instructions();
        }
        function begin() {
            if (!enabled()) return;
            clearInput();
            live = true;
            pointer = pending = false;
            revision++;
            menus.sync();
            instructions();
            if (gameMode !== 'horse') audio.speak(hint.textContent);
        }
        function takePointer() {
            if (!switchShot()) return;
            clearInput();
            pointer = true;
            pending = false;
            controls?.reset();
            aimPause?.reset();
            revision++;
            gameState = 'AIMING';
            instructions();
        }
        function interrupt() {
            menus.cancelMenu();
            controls?.reset();
            pending = false;
            if (pointer) {
                clearInput();
                pointer = false;
                gameState = 'AIMING';
                chargePower = 0;
                bar.style.display = 'none';
                instructions();
            }
            revision++;
        }
        function update() {
            if (gameState !== 'AIMING' && gameState !== 'CHARGING') return instructions();
            if (incremental() || !NarbeScanManager.getSettings().autoScan) aimPause?.reset();
            if (live !== enabled()) {
                end();
                clearInput();
                gameState = 'AIMING';
                chargePower = 0;
                bar.style.display = 'none';
                begin();
            }
            instructions();
        }
        window.NarbeBasketballTap = {
            active, enabled, begin, end, takePointer, identity, menuActive, switchShot, aimPause, powerCycle,
            frozen: () => pending || away || document.hidden || !!controls?.frozen(),
            menuDown: menus.menuDown, menuUp: menus.menuUp, cancelMenu: menus.cancelMenu
        };
        window.addEventListener('narbe-tap-freeze', ({detail}) => {
            // On Press starts moving immediately, even if a switch stays down.
            pending = switchShot() && detail.frozen && NarbeScanManager.getSettings().selectionActivation !== 'press';
        });
        window.addEventListener('narbe-tap-action', ({detail}) => {
            if (!switchShot() || detail.code !== 'Enter') return;
            if (aimPause?.highlighted) return MenuManager.pause();
            if (gameState === 'AIMING') {
                powerCycle?.reset();
                Input.startCharging();
                instructions();
                audio.speak(incremental() ? 'Zero power. Choose More power, then Shoot.' :
                    'Power rises and falls. Use ' + label('select') + ' again to shoot.');
            } else if (gameState === 'CHARGING') shootBall();
        });
        window.addEventListener('blur', () => { away = true; interrupt(); });
        window.addEventListener('focus', () => { away = false; });
        window.addEventListener('touchcancel', interrupt);
        document.addEventListener('visibilitychange', () => { if (document.hidden) interrupt(); });
        document.addEventListener('narbe-input-cancelled', interrupt);
        NarbeScanManager.subscribe(update);
        update();
    }
    BB.TapPlay = {install};
})(window.BB);
