import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FactoryCanvas } from './canvas/FactoryCanvas';
import { InvestigationDrawer } from './components/InvestigationDrawer';
import { SectorQuickNav } from './components/SectorQuickNav';
import { ShiftReportModal } from './components/ShiftReportModal';
import { StartScreen } from './components/StartScreen';
import { TopClockBar } from './components/TopClockBar';
import { industrialAudio } from './engine/audio';
import { SimulationEngine } from './engine/simulation';
import {
  GamePhase,
  InterventionType,
  InvestigationTool,
  MachineId,
  ShiftReport,
  SimulationSnapshot,
  SpeedMultiplier,
} from './engine/types';

function shouldAutostart(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('autostart') === '1';
}

export default function App() {
  const engineRef = useRef<SimulationEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new SimulationEngine();
  }
  const engine = engineRef.current;

  const [phase, setPhase] = useState<GamePhase>(() =>
    shouldAutostart() ? 'playing' : 'title'
  );
  const [snapshot, setSnapshot] = useState<SimulationSnapshot>(() =>
    engine.getSnapshot()
  );
  const [selectedMachineId, setSelectedMachineId] = useState<MachineId | null>(
    null
  );
  const [drawerInitialTool, setDrawerInitialTool] =
    useState<InvestigationTool | null>(null);
  const [shiftReport, setShiftReport] = useState<ShiftReport | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraMoved, setCameraMoved] = useState(false);
  const [recenterNonce, setRecenterNonce] = useState(0);

  // Espelha estado da máquina de estados em document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  // Registra callbacks do motor para som e encerramento de turno
  useEffect(() => {
    engine.callbacks = {
      onFindingComplete: () => {
        industrialAudio.playFindingReady();
        setSnapshot(engine.getSnapshot());
      },
      onShiftFinished: () => {
        industrialAudio.playShiftBell();
        setSnapshot(engine.getSnapshot());
        setShiftReport(engine.getShiftReport());
        setSelectedMachineId(null);
        setPhase('gameover');
      },
    };
  }, [engine]);

  // Atualiza HUD React a ~6 Hz (nunca acoplado ao loop do Canvas)
  useEffect(() => {
    if (phase !== 'playing') return;
    setSnapshot(engine.getSnapshot());
    const id = window.setInterval(() => {
      setSnapshot(engine.getSnapshot());
    }, 160);
    return () => window.clearInterval(id);
  }, [engine, phase]);

  // Hook invisível para verificação automatizada do encerramento de turno (sem UI)
  useEffect(() => {
    const win = window as unknown as {
      __fabricaAdvanceMin?: (minutes: number) => void;
    };
    win.__fabricaAdvanceMin = (minutes: number) => {
      const prevSpeed = engine.clock.speed;
      engine.setSpeed(1);
      const steps = Math.ceil(minutes / 0.05);
      for (let i = 0; i < steps; i++) {
        engine.step(0.05);
      }
      engine.setSpeed(prevSpeed);
      setSnapshot(engine.getSnapshot());
    };
    return () => {
      delete win.__fabricaAdvanceMin;
    };
  }, [engine]);

  const handleStartShift = useCallback(() => {
    engine.reset();
    setShiftReport(null);
    setSelectedMachineId(null);
    setDrawerInitialTool(null);
    setCameraMoved(false);
    setRecenterNonce((n) => n + 1);
    setSnapshot(engine.getSnapshot());
    setPhase('playing');
    industrialAudio.playShiftBell();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [engine]);

  const handleSelectMachine = useCallback(
    (machineId: MachineId | null, openTalk = false) => {
      if (machineId) {
        industrialAudio.playSelect();
      }
      setSelectedMachineId(machineId);
      setDrawerInitialTool(openTalk ? 'talk' : null);
      if (machineId && openTalk) {
        const existing = engine.findings[machineId]?.talk;
        if (!existing) {
          engine.startInvestigation(machineId, 'talk');
          setSnapshot(engine.getSnapshot());
        }
      }
    },
    [engine]
  );

  const handleStartInvestigation = useCallback(
    (machineId: MachineId, tool: InvestigationTool) => {
      industrialAudio.playToolStart();
      engine.startInvestigation(machineId, tool);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleCancelInvestigation = useCallback(() => {
    engine.cancelInvestigation();
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleApplyIntervention = useCallback(
    (machineId: MachineId, type: InterventionType) => {
      industrialAudio.playIntervention();
      engine.applyIntervention(machineId, type);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleChangeSpeed = useCallback(
    (speed: SpeedMultiplier) => {
      industrialAudio.playSelect();
      engine.setSpeed(speed);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleToggleMute = useCallback(() => {
    const nextMuted = industrialAudio.toggleMute();
    setMuted(nextMuted);
  }, []);

  // Atalhos de teclado: Enter/Espaço inicia turno, 1/3 altera velocidade, M silencia, Esc fecha painel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (phase === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        handleStartShift();
        return;
      }
      if (phase !== 'playing') return;

      if (e.key === '1') {
        handleChangeSpeed(1);
      } else if (e.key === '3') {
        handleChangeSpeed(3);
      } else if (e.key === 'm' || e.key === 'M') {
        handleToggleMute();
      } else if (e.key === 'Escape') {
        setSelectedMachineId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, handleStartShift, handleChangeSpeed, handleToggleMute]);

  const observingMachineId = useMemo<MachineId | null>(() => {
    if (
      snapshot.activeInvestigation &&
      snapshot.activeInvestigation.tool === 'observe'
    ) {
      return snapshot.activeInvestigation.machineId;
    }
    return null;
  }, [snapshot.activeInvestigation]);

  const selectedMachine = selectedMachineId
    ? snapshot.machines[selectedMachineId]
    : null;
  const selectedWorker = selectedMachine
    ? snapshot.workers[selectedMachine.workerId]
    : null;

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0e131b]">
      {/* Canvas isométrico 2.5D sempre montado e isolado do HUD */}
      <FactoryCanvas
        engine={engine}
        phase={phase}
        selectedMachineId={selectedMachineId}
        observingMachineId={observingMachineId}
        recenterNonce={recenterNonce}
        onSelectMachine={handleSelectMachine}
        onCameraMoved={setCameraMoved}
      />

      {/* Tela inicial sobre o diorama ao vivo */}
      {phase === 'title' && <StartScreen onStart={handleStartShift} />}

      {/* HUD mínimo e contínuo durante o turno */}
      {phase === 'playing' && (
        <>
          <TopClockBar
            elapsedMin={snapshot.elapsedMin}
            shiftDurationMin={snapshot.shiftDurationMin}
            speed={snapshot.speed}
            orders={snapshot.orders}
            goodPacked={snapshot.goodPacked}
            muted={muted}
            onChangeSpeed={handleChangeSpeed}
            onToggleMute={handleToggleMute}
          />

          <SectorQuickNav
            machines={snapshot.machines}
            selectedMachineId={selectedMachineId}
            activeInvestigation={snapshot.activeInvestigation}
            cameraMoved={cameraMoved}
            onSelectMachine={(id) => handleSelectMachine(id, false)}
            onRecenter={() => setRecenterNonce((n) => n + 1)}
          />

          {selectedMachine && selectedWorker && (
            <InvestigationDrawer
              machine={selectedMachine}
              worker={selectedWorker}
              elapsedMin={snapshot.elapsedMin}
              activeInvestigation={snapshot.activeInvestigation}
              findings={snapshot.findings[selectedMachine.id] ?? {}}
              initialToolFocus={drawerInitialTool}
              onStartInvestigation={handleStartInvestigation}
              onCancelInvestigation={handleCancelInvestigation}
              onApplyIntervention={handleApplyIntervention}
              onClose={() => setSelectedMachineId(null)}
            />
          )}
        </>
      )}

      {/* Relatório final às 16:00 */}
      {phase === 'gameover' && shiftReport && (
        <ShiftReportModal report={shiftReport} onRestart={handleStartShift} />
      )}
    </main>
  );
}
