import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FactoryCanvas } from './canvas/FactoryCanvas';
import { InvestigationDrawer } from './components/InvestigationDrawer';
import { ManagementPanel } from './components/ManagementPanel';
import { SectorQuickNav } from './components/SectorQuickNav';
import { ShiftReportModal } from './components/ShiftReportModal';
import { StartScreen } from './components/StartScreen';
import { TopClockBar } from './components/TopClockBar';
import { industrialAudio } from './engine/audio';
import { SimulationEngine } from './engine/simulation';
import {
  EmployeeRole,
  InterviewTopic,
  TrainingCourseId,
  ResearchProjectId,
  FacilityType,
  GamePhase,
  InterventionType,
  LogisticsStopId,
  InvestigationTool,
  MachineId,
  ShiftReport,
  SimulationSnapshot,
  SpeedMultiplier,
  ProductId,
  MaintenanceProvider,
  MaintenanceFallback,
  WorkerId,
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
  const [managementOpen, setManagementOpen] = useState(false);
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

  useEffect(() => {
    if (phase === 'playing') {
      industrialAudio.startFactoryAmbience();
      industrialAudio.updateFactoryAmbience(snapshot);
    } else {
      industrialAudio.stopFactoryAmbience();
    }
    return () => industrialAudio.stopFactoryAmbience();
  }, [phase]);

  useEffect(() => {
    if (phase === 'playing') industrialAudio.updateFactoryAmbience(snapshot);
  }, [snapshot, phase]);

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
    setManagementOpen(false);
    setRecenterNonce((n) => n + 1);
    setSnapshot(engine.getSnapshot());
    setPhase('playing');
    industrialAudio.playShiftBell();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [engine]);

  const handleNextDay = useCallback(() => {
    engine.startNextDay();
    setShiftReport(null);
    setSelectedMachineId(null);
    setDrawerInitialTool(null);
    setCameraMoved(false);
    setManagementOpen(false);
    setRecenterNonce((n) => n + 1);
    setSnapshot(engine.getSnapshot());
    setPhase('playing');
    industrialAudio.playShiftBell();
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

  const handleWorkerClick = useCallback((workerId: WorkerId, machineId: MachineId) => {
    const called = engine.callWorkerBack(workerId);
    if (called) { setSelectedMachineId(null); setDrawerInitialTool(null); setSnapshot(engine.getSnapshot()); return true; }
    handleSelectMachine(machineId, true);
    return true;
  }, [engine, handleSelectMachine]);

  const handleEmployeeClick = useCallback((employeeId: string) => {
    const called = engine.callEmployeeBack(employeeId);
    if (called) setSnapshot(engine.getSnapshot());
    return called;
  }, [engine]);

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

  const handleBuildFacility = useCallback((type: FacilityType) => {
    engine.buildFacility(type);
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleExpandFactory = useCallback(() => {
    engine.expandFactory();
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleSignContract = useCallback((offerId: string) => {
    engine.signContract(offerId);
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleDeclineContract = useCallback((offerId: string) => {
    engine.declineContract(offerId);
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleToggleRouteStop = useCallback((stopId: LogisticsStopId) => {
    engine.toggleRouteStop(stopId);
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleMoveRouteStop = useCallback((index: number, direction: -1 | 1) => {
    engine.moveRouteStop(index, direction);
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleDispatchVehicle = useCallback(() => {
    engine.dispatchVehicle();
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleResolveFacilityIssue = useCallback((facilityId: string) => {
    engine.resolveFacilityIssue(facilityId);
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleSetShiftCount = useCallback((count: 1 | 2 | 3) => {
    engine.setShiftCount(count);
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleHireEmployee = useCallback((role: EmployeeRole, shift: 1 | 2 | 3, candidateId: string) => {
    engine.hireEmployee(role, shift, candidateId);
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleDismissEmployee = useCallback((employeeId: string, cause: 'without_cause' | 'just_cause') => {
    engine.dismissEmployee(employeeId, cause);
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleWarnEmployee = useCallback((employeeId: string) => { engine.warnEmployee(employeeId); setSnapshot(engine.getSnapshot()); }, [engine]);

  const handleResolveEmployeeHR = useCallback((employeeId: string) => { engine.resolveEmployeeHR(employeeId); setSnapshot(engine.getSnapshot()); }, [engine]);

  const handleChangeProduct = useCallback((productId: ProductId) => { engine.changeProductionProduct(productId); setSnapshot(engine.getSnapshot()); }, [engine]);

  const handleRequestContractExtension = useCallback((contractId: string) => { engine.requestContractExtension(contractId); setSnapshot(engine.getSnapshot()); }, [engine]);

  const handleScheduleNightMaintenance = useCallback((machineId: MachineId, provider: MaintenanceProvider, fallback: MaintenanceFallback) => { engine.scheduleNightMaintenance(machineId, provider, fallback); setSnapshot(engine.getSnapshot()); }, [engine]);

  const handleInterviewCandidate = useCallback((candidateId: string, topic: InterviewTopic) => {
    engine.interviewCandidate(candidateId, topic);
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleStartTraining = useCallback((employeeId: string, courseId: TrainingCourseId) => {
    engine.startTraining(employeeId, courseId);
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handlePromoteEmployee = useCallback((employeeId: string) => {
    engine.promoteEmployee(employeeId);
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handlePayBonus = useCallback(() => {
    engine.payTeamBonus();
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleAuthorizeOvertime = useCallback(() => {
    engine.authorizeOvertime();
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleStartResearch = useCallback((project: ResearchProjectId) => {
    engine.startResearch(project);
    setSnapshot(engine.getSnapshot());
  }, [engine]);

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
    ? (() => {
        const assigned = snapshot.management.employees.find((employee) => employee.active && employee.shift === snapshot.management.activeShift && employee.linkedWorkerId === selectedMachine.workerId);
        const worker = snapshot.workers[selectedMachine.workerId];
        return assigned ? { ...worker, name: assigned.name } : { ...worker, name: 'Posto sem operador' };
      })()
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
        onWorkerClick={handleWorkerClick}
        onEmployeeClick={handleEmployeeClick}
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
            orders={snapshot.orders.filter((order) => Math.floor(order.deadlineMin / 480) === Math.floor(snapshot.elapsedMin / 480))}
            goodPacked={snapshot.goodPacked}
            muted={muted}
            shiftCount={snapshot.management.shiftCount}
            onChangeSpeed={handleChangeSpeed}
            onToggleMute={handleToggleMute}
          />

          <button
            type="button"
            onClick={() => {
              setSelectedMachineId(null);
              setManagementOpen(true);
            }}
            className="fixed right-3 sm:right-4 bottom-3 sm:bottom-4 z-30 min-h-[42px] px-3.5 rounded-md border border-[#eba030]/45 bg-[#111722]/95 text-[#f0c77f] text-xs font-semibold shadow-[0_6px_20px_rgba(0,0,0,.35)] hover:bg-[#202b3a]"
          >
            Gestão · {Math.round(snapshot.management.cash / 1000)}k
          </button>

          {managementOpen && (
            <ManagementPanel
              management={snapshot.management}
              machines={snapshot.machines}
              elapsedMin={snapshot.elapsedMin}
              onClose={() => setManagementOpen(false)}
              onExpand={handleExpandFactory}
              onBuild={handleBuildFacility}
              onResolveFacilityIssue={handleResolveFacilityIssue}
              onSignContract={handleSignContract}
              onDeclineContract={handleDeclineContract}
              onToggleStop={handleToggleRouteStop}
              onMoveStop={handleMoveRouteStop}
              onDispatch={handleDispatchVehicle}
              onSetShiftCount={handleSetShiftCount}
              onHireEmployee={handleHireEmployee}
              onDismissEmployee={handleDismissEmployee}
              onWarnEmployee={handleWarnEmployee}
              onResolveEmployeeHR={handleResolveEmployeeHR}
              onChangeProduct={handleChangeProduct}
              onRequestContractExtension={handleRequestContractExtension}
              onScheduleNightMaintenance={handleScheduleNightMaintenance}
              onInterviewCandidate={handleInterviewCandidate}
              onStartTraining={handleStartTraining}
              onPromoteEmployee={handlePromoteEmployee}
              onPayBonus={handlePayBonus}
              onAuthorizeOvertime={handleAuthorizeOvertime}
              onStartResearch={handleStartResearch}
            />
          )}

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
              factoryIssues={snapshot.factoryIssues}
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
        <ShiftReportModal report={shiftReport} onRestart={handleNextDay} onNewCompany={handleStartShift} />
      )}
    </main>
  );
}
