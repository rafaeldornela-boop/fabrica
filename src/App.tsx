import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FactoryCanvas } from './canvas/FactoryCanvas';
import {
  ENVIRONMENT_META,
  ENVIRONMENT_ORDER,
  FactoryEnvironmentId,
} from './canvas/environments';
import {
  CanvasHighlightTarget,
  SelectedEntity,
} from './canvas/factoryRenderer';
import { ContextualSheet, ManagementTabId } from './components/ContextualSheet';
import { DirectivesSheet } from './components/DirectivesSheet';
import {
  AlertTriangleIcon,
  BuildingIcon,
  EyeIcon,
  FileTextIcon,
  RecenterIcon,
  SlidersIcon,
  WalletIcon,
} from './components/Icons';
import { InvestigationResultModal } from './components/InvestigationResultModal';
import { ManagementPanel } from './components/ManagementPanel';
import { formatCashFlowSummary } from './components/playerCardFormatters';
import {
  detectNewlyUnlockedNotices,
  formatTalkBubbleFromFinding,
  getPlayerUnlockState,
  PlayerUnlockState,
  UnlockNoticeItem,
} from './components/progressionFlags';
import { ProposalModal } from './components/ProposalModal';
import { ShiftReportModal } from './components/ShiftReportModal';
import { StartScreen } from './components/StartScreen';
import { TopClockBar } from './components/TopClockBar';
import { TutorialBanner } from './components/TutorialBanner';
import {
  advanceTutorialStep,
  createInitialTutorialState,
  dismissTutorial,
  getActiveTutorialContent,
  recordTutorialSignal,
  syncTutorialWithSnapshot,
  TutorialState,
} from './components/tutorialState';
import { WorldActionCard, WorldCardState } from './components/WorldActionCard';
import { industrialAudio } from './engine/audio';
import { getPlayerAttentionItems } from './engine/automationHierarchy';
import { SimulationEngine } from './engine/simulation';
import {
  AuxMachineType,
  CompanyDirectiveId,
  EmployeeRole,
  EquipmentTechId,
  FacilityType,
  GamePhase,
  InterventionType,
  InterviewTopic,
  InvestigationFinding,
  InvestigationTool,
  LogisticsStopId,
  MachineId,
  MachineModelId,
  MachineUpgradeId,
  MaintenanceFallback,
  MaintenancePriority,
  MaintenanceProvider,
  ProductId,
  ProductResearchId,
  ResearchProjectId,
  RoutineBudgetLevel,
  ShiftReport,
  SimulationSnapshot,
  SparePartId,
  SpecialToolId,
  SpeedMultiplier,
  TrainingCourseId,
  WarehouseItemId,
} from './engine/types';

function shouldAutostart(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('autostart') === '1';
}

const FACTORY_SAVE_KEY = 'fabrica_save_v1';

function readSavedFactory(): unknown | null {
  try {
    const raw = window.localStorage.getItem(FACTORY_SAVE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function checkAuditorMode(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('debug') === '1';
}

export default function App() {
  const isAuditorMode = checkAuditorMode();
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
  const [selectedEntity, setSelectedEntity] = useState<SelectedEntity | null>(
    null
  );
  const [drawerInitialTool, setDrawerInitialTool] =
    useState<InvestigationTool | null>(null);
  const [shiftReport, setShiftReport] = useState<ShiftReport | null>(null);
  const [muted, setMuted] = useState(false);
  const [managementOpen, setManagementOpen] = useState(false);
  const [managementTab, setManagementTab] = useState<ManagementTabId>('structure');
  const [worldCard, setWorldCard] = useState<WorldCardState | null>(null);
  const [directivesOpen, setDirectivesOpen] = useState(false);
  const [areaMenuOpen, setAreaMenuOpen] = useState(false);
  const [forcedProposalId, setForcedProposalId] = useState<string | null>(null);
  const [cameraMoved, setCameraMoved] = useState(false);
  const [recenterNonce, setRecenterNonce] = useState(0);
  const [activeEnvironment, setActiveEnvironment] =
    useState<FactoryEnvironmentId>('factory');
  const [uiTalkBubbles, setUiTalkBubbles] = useState<
    Partial<Record<MachineId, { text: string; createdAtMin: number; expiresAtMin: number }>>
  >({});
  const [activeFindingModal, setActiveFindingModal] =
    useState<InvestigationFinding | null>(null);
  const [tutorialState, setTutorialState] = useState<TutorialState>(() =>
    createInitialTutorialState({ isAuditorMode })
  );
  const [unlockNotice, setUnlockNotice] = useState<UnlockNoticeItem | null>(null);
  const [hasSavedGame, setHasSavedGame] = useState<boolean>(() => Boolean(readSavedFactory()));
  const prevUnlockRef = useRef<PlayerUnlockState | null>(null);

  // Espelha estado da máquina de estados em document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  // Registra callbacks do motor para som e encerramento de turno
  useEffect(() => {
    engine.callbacks = {
      onFindingComplete: (finding) => {
        industrialAudio.playFindingReady();
        const snap = engine.getSnapshot();
        setSnapshot(snap);
        if (finding) {
          setActiveFindingModal(finding);
          setTutorialState((prev) => recordTutorialSignal(prev, 'completedInvestigation'));
        }
        if (finding?.tool === 'talk') {
          const absNow = snap.management.totalElapsedMin + snap.elapsedMin;
          const text = formatTalkBubbleFromFinding(finding);
          setUiTalkBubbles((prev) => ({
            ...prev,
            [finding.machineId]: {
              text,
              createdAtMin: absNow,
              expiresAtMin: absNow + 14,
            },
          }));
        }
      },
      onSpontaneousFault: (_machineId, kind) => {
        industrialAudio.playMachineFaultCue(kind);
        setSnapshot(engine.getSnapshot());
      },
      onAuxPaintCycle: () => {
        industrialAudio.playPaintSprayCue();
      },
      onShiftFinished: () => {
        industrialAudio.playShiftBell();
        setSnapshot(engine.getSnapshot());
        setShiftReport(engine.getShiftReport());
        setSelectedEntity(null);
        setManagementOpen(false);
        setWorldCard(null);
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

  // Hook invisível para verificação automatizada (sem UI)
  useEffect(() => {
    const win = window as unknown as {
      __fabricaAdvanceMin?: (minutes: number) => void;
      __fabricaSetCash?: (amount: number) => void;
      __fabricaNextDay?: () => void;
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
    win.__fabricaSetCash = (amount: number) => {
      engine.management.cash = amount;
      setSnapshot(engine.getSnapshot());
    };
    win.__fabricaNextDay = () => {
      engine.startNextDay();
      setShiftReport(null);
      setPhase('playing');
      setSnapshot(engine.getSnapshot());
    };
    return () => {
      delete win.__fabricaAdvanceMin;
      delete win.__fabricaSetCash;
      delete win.__fabricaNextDay;
    };
  }, [engine]);

  const handleStartShift = useCallback(() => {
    engine.reset();
    const freshSnap = engine.getSnapshot();
    setShiftReport(null);
    setSelectedEntity(null);
    setDrawerInitialTool(null);
    setCameraMoved(false);
    setManagementOpen(false);
    setWorldCard(null);
    setAreaMenuOpen(false);
    setUiTalkBubbles({});
    setActiveFindingModal(null);
    setUnlockNotice(null);
    prevUnlockRef.current = getPlayerUnlockState(freshSnap, { isAuditorMode });
    setTutorialState(createInitialTutorialState({ isAuditorMode }));
    setRecenterNonce((n) => n + 1);
    setSnapshot(freshSnap);
    setPhase('playing');
    industrialAudio.playShiftBell();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [engine, isAuditorMode]);

  const saveCurrentFactory = useCallback(() => {
    try {
      const payload = engine.serializeSaveData();
      window.localStorage.setItem(FACTORY_SAVE_KEY, JSON.stringify(payload));
      setHasSavedGame(true);
    } catch {
      // ignora erro de quota
    }
  }, [engine]);

  const handleContinueSaved = useCallback(() => {
    const saved = readSavedFactory();
    if (!saved || !engine.restoreFromSaveData(saved)) return;
    const loadedSnap = engine.getSnapshot();
    setShiftReport(null);
    setSelectedEntity(null);
    setDrawerInitialTool(null);
    setCameraMoved(false);
    setManagementOpen(false);
    setWorldCard(null);
    setAreaMenuOpen(false);
    setUiTalkBubbles({});
    setActiveFindingModal(null);
    setUnlockNotice(null);
    prevUnlockRef.current = getPlayerUnlockState(loadedSnap, { isAuditorMode });
    setTutorialState(createInitialTutorialState({ isAuditorMode }));
    setRecenterNonce((n) => n + 1);
    setSnapshot(loadedSnap);
    setPhase('playing');
    industrialAudio.playShiftBell();
  }, [engine, isAuditorMode]);

  useEffect(() => {
    if (phase !== 'playing') return;
    const id = window.setInterval(() => saveCurrentFactory(), 8000);
    const onBeforeUnload = () => saveCurrentFactory();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [phase, saveCurrentFactory]);

  const handleNextDay = useCallback(() => {
    engine.startNextDay();
    setShiftReport(null);
    setSelectedEntity(null);
    setDrawerInitialTool(null);
    setCameraMoved(false);
    setManagementOpen(false);
    setWorldCard(null);
    setAreaMenuOpen(false);
    setUiTalkBubbles({});
    setActiveFindingModal(null);
    setActiveEnvironment('factory');
    setRecenterNonce((n) => n + 1);
    setSnapshot(engine.getSnapshot());
    setPhase('playing');
    industrialAudio.playShiftBell();
  }, [engine]);

  const unlockState = useMemo(
    () => getPlayerUnlockState(snapshot, { isAuditorMode }),
    [snapshot, isAuditorMode]
  );

  useEffect(() => {
    if (phase !== 'playing' || isAuditorMode) return;
    if (!prevUnlockRef.current) {
      prevUnlockRef.current = unlockState;
      return;
    }
    const notices = detectNewlyUnlockedNotices(prevUnlockRef.current, unlockState);
    if (notices.length > 0) {
      setUnlockNotice(notices[0]);
    }
    prevUnlockRef.current = unlockState;
  }, [phase, isAuditorMode, unlockState]);

  useEffect(() => {
    if (phase !== 'playing') return;
    setTutorialState((prev) => syncTutorialWithSnapshot(prev, snapshot));
  }, [phase, snapshot]);

  const activeTutorial = useMemo(
    () => (isAuditorMode ? null : getActiveTutorialContent(tutorialState)),
    [isAuditorMode, tutorialState]
  );

  const handleSelectEntity = useCallback(
    (entity: SelectedEntity | null) => {
      setAreaMenuOpen(false);
      if (entity) {
        if (
          !isAuditorMode &&
          !unlockState.dockUnlocked &&
          (entity.kind === 'dispatch_stock' || entity.kind === 'vehicle')
        ) {
          return;
        }
        if (
          !isAuditorMode &&
          !unlockState.structurePlotsUnlocked &&
          entity.kind === 'expansion_plot'
        ) {
          return;
        }
        industrialAudio.playSelect();
        setDirectivesOpen(false);
        setWorldCard(null);
        if (entity.kind === 'portal') {
          setActiveEnvironment(entity.targetEnv);
          setSelectedEntity(null);
          setDrawerInitialTool(null);
          return;
        }
        if (entity.kind === 'expansion_plot') {
          setSelectedEntity(null);
          setDrawerInitialTool(null);
          if (isAuditorMode) {
            setManagementTab('structure');
            setManagementOpen(true);
          } else {
            setWorldCard({ kind: 'structure', direction: entity.direction ?? 'east' });
          }
          return;
        }
        if (entity.kind === 'employee') {
          engine.inspectEmployeeInstant(entity.employeeId);
          setSnapshot(engine.getSnapshot());
          setTutorialState((prev) => recordTutorialSignal(prev, 'inspectedEmployee'));
        } else if (entity.kind === 'worker') {
          engine.inspectWorkerInstant(entity.workerId);
          setSnapshot(engine.getSnapshot());
          setTutorialState((prev) => recordTutorialSignal(prev, 'inspectedEmployee'));
        }
      }
      setSelectedEntity(entity);
      setDrawerInitialTool(
        entity?.kind === 'machine' && entity.openTalk ? 'talk' : null
      );
    },
    [engine, isAuditorMode, unlockState.dockUnlocked, unlockState.structurePlotsUnlocked]
  );

  const handleOpenManagement = useCallback(
    (tab: ManagementTabId = 'structure') => {
      industrialAudio.playSelect();
      setSelectedEntity(null);
      setDirectivesOpen(false);
      setAreaMenuOpen(false);
      if (isAuditorMode) {
        setWorldCard(null);
        setManagementTab(tab);
        setManagementOpen(true);
      } else {
        setWorldCard(tab === 'structure' ? { kind: 'structure', direction: 'east' } : { kind: 'accounting' });
      }
    },
    [isAuditorMode]
  );

  const handleToggleDirectivesSheet = useCallback(() => {
    industrialAudio.playSelect();
    setSelectedEntity(null);
    setManagementOpen(false);
    setWorldCard(null);
    setAreaMenuOpen(false);
    setDirectivesOpen((open) => !open);
  }, []);

  const handleToggleDirective = useCallback(
    (directive: CompanyDirectiveId) => {
      industrialAudio.playSelect();
      engine.toggleCompanyDirective(directive);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleChangeBudgetLevel = useCallback(
    (level: RoutineBudgetLevel) => {
      industrialAudio.playSelect();
      engine.setRoutineBudgetLevel(level);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleResolveProposal = useCallback(
    (proposalId: string, decision: 'approve' | 'reject' | 'postpone') => {
      if (decision === 'approve') industrialAudio.playIntervention();
      else industrialAudio.playSelect();
      const result = engine.resolveProposal(proposalId, decision);
      if (result.ok) {
        setForcedProposalId(null);
      }
      setSnapshot(engine.getSnapshot());
      return result;
    },
    [engine]
  );

  const handleGrantEmployeeRaise = useCallback(
    (employeeId: string) => {
      industrialAudio.playIntervention();
      engine.grantEmployeeRaise(employeeId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleDeclineEmployeeRaise = useCallback(
    (employeeId: string) => {
      industrialAudio.playSelect();
      engine.declineEmployeeRaise(employeeId);
      setSnapshot(engine.getSnapshot());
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
      if (type === 'maintenance') {
        setTutorialState((prev) => recordTutorialSignal(prev, 'triggeredMaintenance'));
      }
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

  const handleBuildFacility = useCallback(
    (type: FacilityType) => {
      engine.buildFacility(type);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleExpandFactory = useCallback(() => {
    engine.expandFactory();
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleSignContract = useCallback(
    (offerId: string) => {
      engine.signContract(offerId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleDeclineContract = useCallback(
    (offerId: string) => {
      engine.declineContract(offerId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleToggleRouteStop = useCallback(
    (stopId: LogisticsStopId) => {
      engine.toggleRouteStop(stopId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleMoveRouteStop = useCallback(
    (index: number, direction: -1 | 1) => {
      engine.moveRouteStop(index, direction);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleDispatchVehicle = useCallback(() => {
    engine.dispatchVehicle();
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleResolveFacilityIssue = useCallback(
    (facilityId: string) => {
      engine.resolveFacilityIssue(facilityId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleSetShiftCount = useCallback(
    (count: 1 | 2 | 3) => {
      engine.setShiftCount(count);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleHireEmployee = useCallback(
    (role: EmployeeRole, shift: 1 | 2 | 3, candidateId: string) => {
      engine.hireEmployee(role, shift, candidateId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleDismissEmployee = useCallback(
    (employeeId: string, cause: 'without_cause' | 'just_cause') => {
      engine.dismissEmployee(employeeId, cause);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleWarnEmployee = useCallback(
    (employeeId: string) => {
      engine.warnEmployee(employeeId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleResolveEmployeeHR = useCallback(
    (employeeId: string) => {
      engine.resolveEmployeeHR(employeeId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleChangeProduct = useCallback(
    (productId: ProductId) => {
      engine.changeProductionProduct(productId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleRequestContractExtension = useCallback(
    (contractId: string) => {
      engine.requestContractExtension(contractId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleScheduleNightMaintenance = useCallback(
    (
      machineId: MachineId,
      provider: MaintenanceProvider,
      fallback: MaintenanceFallback
    ) => {
      engine.scheduleNightMaintenance(machineId, provider, fallback);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleInterviewCandidate = useCallback(
    (candidateId: string, topic: InterviewTopic) => {
      engine.interviewCandidate(candidateId, topic);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleStartTraining = useCallback(
    (employeeId: string, courseId: TrainingCourseId) => {
      engine.startTraining(employeeId, courseId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handlePromoteEmployee = useCallback(
    (employeeId: string) => {
      engine.promoteEmployee(employeeId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleAssignEmployeeToMachine = useCallback(
    (employeeId: string, machineId: MachineId | null) => {
      industrialAudio.playSelect();
      engine.assignEmployeeToMachine(employeeId, machineId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleChangeEmployeeRole = useCallback(
    (employeeId: string, newRole: EmployeeRole) => {
      industrialAudio.playSelect();
      engine.changeEmployeeRole(employeeId, newRole);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleGrantEmployeeDayOff = useCallback(
    (employeeId: string) => {
      industrialAudio.playSelect();
      engine.grantEmployeeDayOff(employeeId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleCallEmployeeBack = useCallback(
    (employeeId: string) => {
      industrialAudio.playIntervention();
      engine.callEmployeeBack(employeeId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleAskSupervisorToCallBack = useCallback(
    (employeeId: string) => {
      industrialAudio.playDialogueCue();
      engine.askSupervisorToCallEmployeeBack(employeeId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handlePayBonus = useCallback(() => {
    engine.payTeamBonus();
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleAuthorizeOvertime = useCallback(() => {
    engine.authorizeOvertime();
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleStartResearch = useCallback(
    (project: ResearchProjectId) => {
      engine.startResearch(project);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleStartProductResearch = useCallback(
    (project: ProductResearchId) => {
      industrialAudio.playSelect();
      engine.startProductResearch(project);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleStartEquipmentTechResearch = useCallback(
    (techId: EquipmentTechId) => {
      industrialAudio.playSelect();
      engine.startEquipmentTechResearch(techId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleUpgradeMachine = useCallback(
    (machineId: MachineId, modelId: MachineModelId) => {
      industrialAudio.playIntervention();
      engine.upgradeMachineModel(machineId, modelId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleStartCommissioningItem = useCallback(
    (machineId: MachineId, itemId: string) => {
      industrialAudio.playIntervention();
      engine.startCommissioningItem(machineId, itemId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleGuideCommissioning = useCallback(
    (machineId: MachineId) => {
      industrialAudio.playDialogueCue();
      engine.guideCommissioning(machineId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleFollowUpCommissioning = useCallback(
    (machineId: MachineId) => {
      industrialAudio.playSelect();
      engine.followUpCommissioning(machineId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleBuyMachineUpgrade = useCallback(
    (machineId: MachineId, upgradeId: MachineUpgradeId) => {
      industrialAudio.playIntervention();
      engine.buyMachineUpgrade(machineId, upgradeId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleBuyAuxMachine = useCallback(
    (
      type: AuxMachineType,
      placement?: { hallId: string; gridX: number; gridY: number }
    ) => {
      industrialAudio.playIntervention();
      const created = engine.buyAuxMachine(type, placement);
      setSnapshot(engine.getSnapshot());
      if (created && placement) {
        setSelectedEntity({ kind: 'aux_machine', auxMachineId: created.id });
      }
    },
    [engine]
  );

  const handleMaintainAuxMachine = useCallback(
    (auxId: string) => {
      industrialAudio.playIntervention();
      engine.maintainAuxMachine(auxId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleBuySparePart = useCallback(
    (partId: SparePartId) => {
      industrialAudio.playSelect();
      engine.buySparePart(partId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleBuyWarehouseSupply = useCallback(
    (itemId: WarehouseItemId, packCount = 1) => {
      industrialAudio.playSelect();
      engine.buyWarehouseSupply(itemId, packCount);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleRequestWarehouseInventoryAudit = useCallback(() => {
    industrialAudio.playSelect();
    engine.requestWarehouseInventoryAudit();
    setSnapshot(engine.getSnapshot());
  }, [engine]);

  const handleResolveWarehouseAlert = useCallback(
    (
      alertId: string,
      action: 'order_replacement' | 'reconcile_ledger' | 'quarantine_damaged' | 'acknowledge'
    ) => {
      industrialAudio.playIntervention();
      engine.resolveWarehouseAlert(alertId, action);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleReprioritizeWarehouseRequest = useCallback(
    (requestId: string, priority: 1 | 2 | 3 | 4 | 5) => {
      industrialAudio.playSelect();
      engine.reprioritizeWarehouseRequest(requestId, priority);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleBuySpecialTool = useCallback(
    (toolId: SpecialToolId) => {
      industrialAudio.playIntervention();
      engine.buySpecialTool(toolId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleCreateMaintenanceCall = useCallback(
    (params: {
      machineId?: MachineId;
      auxMachineId?: string;
      priority?: MaintenancePriority;
      stopMachine?: boolean;
    }) => {
      industrialAudio.playSelect();
      engine.createMaintenanceCall({
        ...params,
        source: 'player',
        callerName: 'Gerência',
      });
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleAssignTicket = useCallback(
    (ticketId: string, mechanicId: string | null) => {
      industrialAudio.playSelect();
      engine.assignTicketToMechanic(ticketId, mechanicId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleReprioritizeTicket = useCallback(
    (ticketId: string, priority: MaintenancePriority) => {
      industrialAudio.playSelect();
      engine.reprioritizeTicket(ticketId, priority);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleApproveWorkaround = useCallback(
    (ticketId: string) => {
      industrialAudio.playIntervention();
      engine.approveTemporaryWorkaround(ticketId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleOutsourceTicket = useCallback(
    (ticketId: string) => {
      industrialAudio.playIntervention();
      engine.dispatchOutsourcedMaintenance(ticketId);
      setSnapshot(engine.getSnapshot());
    },
    [engine]
  );

  const handleVerifyMechanicService = useCallback(
    (mechanicOrTicketId: string) => {
      industrialAudio.playSelect();
      const res = engine.verifyMechanicService(mechanicOrTicketId);
      setSnapshot(engine.getSnapshot());
      return res;
    },
    [engine]
  );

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
        setManagementOpen(false);
        setWorldCard(null);
        setSelectedEntity(null);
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

  const attentionItems = useMemo(
    () =>
      getPlayerAttentionItems(
        snapshot.management,
        snapshot.machines,
        snapshot.elapsedMin
      ),
    [snapshot.management, snapshot.machines, snapshot.elapsedMin]
  );
  const managementAttentionCount = attentionItems.length;
  const cashSummary = useMemo(
    () => formatCashFlowSummary(snapshot.management),
    [snapshot.management]
  );

  const activeDirectives = snapshot.management.directives ?? ['production'];
  const allOpenProposals = unlockState.proposalsUnlocked
    ? (snapshot.management.proposals ?? []).filter(
        (p) => p.status === 'pending' || p.status === 'postponed'
      )
    : [];
  const pendingProposals = allOpenProposals.filter((p) => p.status === 'pending');
  const activeModalProposal = unlockState.proposalsUnlocked
    ? forcedProposalId
      ? allOpenProposals.find((p) => p.id === forcedProposalId) ?? null
      : !managementOpen && !worldCard && !selectedEntity && !directivesOpen
        ? pendingProposals[0] ?? null
        : null
    : null;

  const showFloatingBgInvestigation =
    snapshot.activeInvestigation !== null &&
    !(
      selectedEntity?.kind === 'machine' &&
      selectedEntity.machineId === snapshot.activeInvestigation.machineId
    );

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#c9dec8]">
      {/* Canvas isométrico 2.5D ocupando toda a tela */}
      <FactoryCanvas
        engine={engine}
        phase={phase}
        selectedEntity={selectedEntity}
        observingMachineId={observingMachineId}
        recenterNonce={recenterNonce}
        activeEnvironment={activeEnvironment}
        uiTalkBubbles={uiTalkBubbles}
        showExpansionLots={unlockState.structurePlotsUnlocked}
        highlightedTarget={activeTutorial?.target ?? null}
        onSelectEntity={handleSelectEntity}
        onCameraMoved={setCameraMoved}
      />

      {/* Tela inicial sobre o diorama ao vivo */}
      {phase === 'title' && <StartScreen onStart={handleStartShift} hasSavedGame={hasSavedGame} onContinueSaved={handleContinueSaved} />}

      {/* HUD mínimo e contextual durante o turno */}
      {phase === 'playing' && (
        <>
          <TopClockBar
            elapsedMin={snapshot.elapsedMin}
            shiftDurationMin={snapshot.shiftDurationMin}
            speed={snapshot.speed}
            orders={snapshot.orders.filter(
              (order) =>
                Math.floor(order.deadlineMin / 480) ===
                Math.floor(snapshot.elapsedMin / 480)
            )}
            goodPacked={snapshot.goodPacked}
            muted={muted}
            shiftCount={snapshot.management.shiftCount}
            highlightGoal={activeTutorial?.target === 'hud_budget_order'}
            onChangeSpeed={handleChangeSpeed}
            onToggleMute={handleToggleMute}
            onTapOrderSummary={() => {
              industrialAudio.playSelect();
              setSelectedEntity(null);
              setDirectivesOpen(false);
              setAreaMenuOpen(false);
              setWorldCard({ kind: 'order' });
            }}
          />

          <TutorialBanner
            tutorialStep={activeTutorial}
            unlockNotice={unlockNotice}
            hiddenByOverlay={Boolean(
              managementOpen ||
                worldCard ||
                selectedEntity ||
                directivesOpen ||
                activeFindingModal ||
                activeModalProposal
            )}
            onAdvanceTutorial={() =>
              setTutorialState((prev) => advanceTutorialStep(prev))
            }
            onDismissTutorial={() =>
              setTutorialState((prev) => dismissTutorial(prev))
            }
            onDismissUnlockNotice={() => setUnlockNotice(null)}
            onFocusTarget={(target: CanvasHighlightTarget) => {
              industrialAudio.playSelect();
              if (target === 'hud_budget_order') {
                setWorldCard({ kind: 'order' });
              } else if (target === 'employees') {
                handleSelectEntity({ kind: 'worker', workerId: 'marcos', machineId: 'press' });
              } else if (target === 'press' || target === 'all_machines') {
                handleSelectEntity({ kind: 'machine', machineId: 'press' });
              } else if (target === 'assembly') {
                handleSelectEntity({ kind: 'machine', machineId: 'assembly' });
              } else if (target === 'packaging') {
                handleSelectEntity({ kind: 'machine', machineId: 'packaging' });
              } else if (target === 'dock') {
                if (unlockState.dockUnlocked) {
                  handleSelectEntity({ kind: 'dispatch_stock' });
                } else {
                  setWorldCard({ kind: 'order' });
                }
              }
            }}
          />

          {/* Dentro de uma sala secundária: apenas um retorno discreto ao chão de fábrica (sem barra de menu fixa) */}
          {!managementOpen && activeEnvironment !== 'factory' && (
            <div
              className={`fixed top-[60px] sm:top-[64px] left-1/2 -translate-x-1/2 z-20 ${
                selectedEntity || directivesOpen ? 'hidden md:flex' : 'flex'
              }`}
            >
              <button
                type="button"
                data-testid="back-to-factory-btn"
                onClick={() => {
                  industrialAudio.playSelect();
                  setSelectedEntity(null);
                  setDirectivesOpen(false);
                  setActiveEnvironment('factory');
                }}
                className="min-h-[44px] px-3.5 rounded-xl bg-white/95 border border-slate-900/15 text-slate-900 text-xs font-bold shadow-[0_4px_14px_rgba(15,23,42,0.14)] hover:bg-white flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <span>← Voltar à Fábrica</span>
                <span className="text-slate-500 font-medium">
                  · {ENVIRONMENT_META[activeEnvironment].shortLabel}
                </span>
              </button>
            </div>
          )}

          {/* Controles flutuantes mínimos nos cantos inferiores (ocultos sob o bottom sheet no celular) */}
          {!managementOpen && (
            <>
              <div
                className={`fixed left-2.5 sm:left-4 bottom-3 sm:bottom-4 z-20 flex flex-wrap items-center gap-2 ${
                  selectedEntity || directivesOpen ? 'hidden md:flex' : 'flex'
                }`}
              >
                {(isAuditorMode || unlockState.structurePlotsUnlocked || unlockState.dockUnlocked) && (
                  <div className="relative">
                    <button
                      type="button"
                      data-testid="quick-areas-toggle"
                      onClick={() => {
                        industrialAudio.playSelect();
                        setAreaMenuOpen((v) => !v);
                      }}
                      aria-label="Mapa dos setores da empresa"
                      title="Mapa dos setores (ou clique nas portas da fábrica)"
                      className={`min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center shadow-[0_4px_14px_rgba(15,23,42,0.14)] cursor-pointer transition-colors ${
                        areaMenuOpen
                          ? 'bg-amber-500 border-amber-600 text-white'
                          : 'bg-white/95 hover:bg-white border-slate-900/15 text-slate-700 hover:text-slate-950'
                      }`}
                    >
                      <BuildingIcon className="w-5 h-5" />
                    </button>

                    {areaMenuOpen && (
                      <div
                        data-testid="quick-areas-popover"
                        className="absolute left-0 bottom-[52px] w-48 rounded-xl bg-white border border-slate-200 shadow-[0_12px_30px_rgba(15,23,42,0.18)] p-1.5 flex flex-col gap-1"
                      >
                        {ENVIRONMENT_ORDER.map((envId) => {
                          const meta = ENVIRONMENT_META[envId];
                          const isActive = activeEnvironment === envId;
                          return (
                            <button
                              key={envId}
                              type="button"
                              data-testid={`env-btn-${envId}`}
                              onClick={() => {
                                industrialAudio.playSelect();
                                setSelectedEntity(null);
                                setDirectivesOpen(false);
                                setAreaMenuOpen(false);
                                setActiveEnvironment(envId);
                              }}
                              className={`text-left min-h-[34px] px-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                isActive
                                  ? 'bg-amber-500 text-white'
                                  : 'text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {meta.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {cameraMoved && (
                  <button
                    type="button"
                    data-testid="recenter-camera"
                    onClick={() => setRecenterNonce((n) => n + 1)}
                    aria-label="Centralizar fábrica"
                    title="Centralizar fábrica"
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-white/95 border border-slate-900/15 text-slate-700 hover:text-slate-950 hover:bg-white flex items-center justify-center shadow-[0_4px_14px_rgba(15,23,42,0.14)] cursor-pointer"
                  >
                    <RecenterIcon className="w-5 h-5" />
                  </button>
                )}

                {showFloatingBgInvestigation && snapshot.activeInvestigation && (
                  <button
                    type="button"
                    onClick={() =>
                      handleSelectEntity({
                        kind: 'machine',
                        machineId: snapshot.activeInvestigation!.machineId,
                      })
                    }
                    className="min-h-[44px] px-2.5 rounded-xl bg-amber-50 border border-amber-400 text-amber-900 flex items-center gap-1.5 shadow-[0_4px_14px_rgba(15,23,42,0.14)] cursor-pointer"
                  >
                    <EyeIcon className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="font-mono tabular-nums text-xs font-bold">
                      {snapshot.machines[snapshot.activeInvestigation.machineId].code} ·{' '}
                      {Math.max(
                        1,
                        Math.ceil(
                          snapshot.activeInvestigation.durationMin -
                            snapshot.activeInvestigation.elapsedMin
                        )
                      )}
                      m
                    </span>
                  </button>
                )}

                {allOpenProposals.length > 0 && !activeModalProposal && (
                  <button
                    type="button"
                    data-testid="pending-proposal-pill"
                    onClick={() => {
                      setSelectedEntity(null);
                      setDirectivesOpen(false);
                      setWorldCard(null);
                      setAreaMenuOpen(false);
                      setForcedProposalId(allOpenProposals[0].id);
                    }}
                    aria-label={`Proposta pendente: ${allOpenProposals[0].title}`}
                    title="Decisões da diretoria"
                    className="min-h-[44px] px-2.5 rounded-xl bg-amber-50 border border-amber-500 text-amber-950 hover:bg-amber-100 flex items-center gap-1.5 shadow-[0_4px_14px_rgba(15,23,42,0.14)] cursor-pointer"
                  >
                    <FileTextIcon className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="min-w-[20px] h-[20px] px-1 rounded-sm bg-amber-500 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                      {allOpenProposals.length}
                    </span>
                  </button>
                )}

                {isAuditorMode && attentionItems.length > 0 && (() => {
                  const topAlert = attentionItems[0];
                  const isUrgent = topAlert.severity === 'urgent';
                  return (
                    <button
                      type="button"
                      data-testid="critical-attention-btn"
                      onClick={() => handleSelectEntity(topAlert.targetEntity)}
                      aria-label={`Decisão pendente: ${topAlert.title}`}
                      title={`${topAlert.title} — ${topAlert.recommendedAction}`}
                      className={`min-h-[44px] px-2.5 rounded-xl border flex items-center gap-1.5 shadow-[0_4px_14px_rgba(15,23,42,0.14)] cursor-pointer ${
                        isUrgent
                          ? 'bg-red-50 border-red-400 text-red-900 hover:bg-red-100'
                          : 'bg-amber-50 border-amber-400 text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      <AlertTriangleIcon
                        className={`w-4 h-4 shrink-0 ${
                          isUrgent ? 'text-red-500' : 'text-amber-600'
                        }`}
                      />
                      <span
                        className={`min-w-[20px] h-[20px] px-1 rounded-sm text-white font-mono text-xs font-bold flex items-center justify-center shrink-0 ${
                          isUrgent ? 'bg-red-500' : 'bg-amber-500'
                        }`}
                      >
                        {attentionItems.length}
                      </span>
                    </button>
                  );
                })()}
              </div>

              <div
                className={`fixed right-2.5 sm:right-4 bottom-3 sm:bottom-4 z-20 items-center gap-2 ${
                  selectedEntity || directivesOpen || worldCard ? 'hidden md:flex' : 'flex'
                }`}
              >
                {unlockState.directivesUnlocked && (
                  <button
                    type="button"
                    data-testid="open-directives"
                    onClick={handleToggleDirectivesSheet}
                    aria-label="Abrir diretrizes estratégicas"
                    title="Diretrizes da empresa"
                    className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold shadow-[0_4px_14px_rgba(15,23,42,0.14)] flex items-center gap-1.5 cursor-pointer transition-colors ${
                      directivesOpen
                        ? 'border-amber-500 bg-amber-500 text-white'
                        : 'border-slate-900/15 bg-white/95 text-slate-700 hover:bg-white hover:text-slate-950'
                    }`}
                  >
                    <SlidersIcon className="w-4 h-4" />
                    <span
                      className={`min-w-[20px] h-[20px] px-1 rounded-sm font-mono text-xs font-bold flex items-center justify-center ${
                        directivesOpen
                          ? 'bg-white/25 text-white'
                          : 'bg-sky-100 text-sky-800'
                      }`}
                    >
                      {activeDirectives.length}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="open-accounting"
                  onClick={() => {
                    industrialAudio.playSelect();
                    setSelectedEntity(null);
                    setDirectivesOpen(false);
                    setAreaMenuOpen(false);
                    setWorldCard({ kind: 'accounting' });
                  }}
                  aria-label={`Orçamento e caixa: R$ ${Math.round(snapshot.management.cash).toLocaleString('pt-BR')}`}
                  title="Orçamento e caixa da fábrica"
                  className={`min-h-[44px] px-3 rounded-xl bg-white/95 text-slate-900 text-xs font-bold shadow-[0_4px_14px_rgba(15,23,42,0.14)] hover:bg-white flex items-center gap-1.5 cursor-pointer transition-colors ${
                    activeTutorial?.target === 'hud_budget_order'
                      ? 'border-2 border-amber-500 ring-2 ring-amber-400/50'
                      : 'border border-slate-900/15'
                  }`}
                >
                  <WalletIcon className="w-4 h-4 text-amber-600" />
                  <span className="font-mono tabular-nums" data-testid="hud-cash-value">
                    R$ {Math.round(snapshot.management.cash).toLocaleString('pt-BR')}
                  </span>
                  <span
                    className={`font-mono text-xs font-bold ${
                      cashSummary.trend === 'up'
                        ? 'text-emerald-600'
                        : cashSummary.trend === 'down'
                          ? 'text-red-600'
                          : 'text-slate-400'
                    }`}
                  >
                    {cashSummary.trend === 'up' ? '↑' : cashSummary.trend === 'down' ? '↓' : '·'}
                  </span>
                </button>

                {isAuditorMode && (
                  <button
                    type="button"
                    data-testid="open-management"
                    onClick={() => handleOpenManagement('structure')}
                    aria-label="Abrir modo auditor"
                    className="min-h-[44px] px-3 rounded-xl border border-slate-900/15 bg-slate-900 text-white text-xs font-bold shadow-[0_4px_14px_rgba(15,23,42,0.14)] hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Auditor</span>
                    {managementAttentionCount > 0 && (
                      <span className="min-w-[20px] h-[20px] px-1 rounded-sm bg-red-500 text-white font-mono text-xs font-bold flex items-center justify-center">
                        {managementAttentionCount}
                      </span>
                    )}
                  </button>
                )}
              </div>
            </>
          )}

          {/* Diretrizes estratégicas da empresa */}
          {unlockState.directivesUnlocked && directivesOpen && !managementOpen && (
            <DirectivesSheet
              activeDirectives={activeDirectives}
              routineBudgetLevel={snapshot.management.routineBudgetLevel ?? 'balanced'}
              activeFinancings={snapshot.management.activeFinancings ?? []}
              onToggleDirective={handleToggleDirective}
              onChangeBudgetLevel={handleChangeBudgetLevel}
              onClose={() => setDirectivesOpen(false)}
            />
          )}

          {/* Bottom sheet contextual ao tocar em qualquer objeto da fábrica */}
          {selectedEntity && !managementOpen && (
            <ContextualSheet
              isAuditorMode={isAuditorMode}
              entity={selectedEntity}
              snapshot={snapshot}
              initialToolFocus={drawerInitialTool}
              onStartInvestigation={handleStartInvestigation}
              onCancelInvestigation={handleCancelInvestigation}
              onApplyIntervention={handleApplyIntervention}
              onStartCommissioningItem={handleStartCommissioningItem}
              onGuideCommissioning={handleGuideCommissioning}
              onFollowUpCommissioning={handleFollowUpCommissioning}
              onBuyMachineUpgrade={handleBuyMachineUpgrade}
              onChangeProduct={handleChangeProduct}
              onSignContract={handleSignContract}
              onDeclineContract={handleDeclineContract}
              onStartResearch={handleStartResearch}
              onStartProductResearch={handleStartProductResearch}
              onStartEquipmentTechResearch={handleStartEquipmentTechResearch}
              onGrantEmployeeRaise={handleGrantEmployeeRaise}
              onDeclineEmployeeRaise={handleDeclineEmployeeRaise}
              onPromoteEmployee={handlePromoteEmployee}
              onAssignEmployeeToMachine={handleAssignEmployeeToMachine}
              onChangeEmployeeRole={handleChangeEmployeeRole}
              onGrantEmployeeDayOff={handleGrantEmployeeDayOff}
              onCallEmployeeBack={handleCallEmployeeBack}
              onAskSupervisorToCallBack={handleAskSupervisorToCallBack}
              onWarnEmployee={handleWarnEmployee}
              onDismissEmployee={handleDismissEmployee}
              onDispatchVehicle={handleDispatchVehicle}
              onResolveFacilityIssue={handleResolveFacilityIssue}
              onBuyAuxMachine={handleBuyAuxMachine}
              onMaintainAuxMachine={handleMaintainAuxMachine}
              onBuySparePart={handleBuySparePart}
              onBuyWarehouseSupply={handleBuyWarehouseSupply}
              onRequestWarehouseInventoryAudit={handleRequestWarehouseInventoryAudit}
              onResolveWarehouseAlert={handleResolveWarehouseAlert}
              onReprioritizeWarehouseRequest={handleReprioritizeWarehouseRequest}
              onBuySpecialTool={handleBuySpecialTool}
              onCreateMaintenanceCall={handleCreateMaintenanceCall}
              onApproveWorkaround={handleApproveWorkaround}
              onOutsourceTicket={handleOutsourceTicket}
              onVerifyMechanicService={handleVerifyMechanicService}
              onSelectEntity={handleSelectEntity}
              onOpenManagement={handleOpenManagement}
              onOpenFinding={(finding) => setActiveFindingModal(finding)}
              onClose={() => setSelectedEntity(null)}
            />
          )}

          {/* Janela automática de resultado ao concluir Observar ou Conversar */}
          {activeFindingModal && !managementOpen && (
            <InvestigationResultModal
              finding={activeFindingModal}
              snapshot={snapshot}
              canApplyBasicMaintenance={unlockState.basicMaintenanceUnlocked}
              onStartMaintenance={(mId) => handleApplyIntervention(mId, 'maintenance')}
              onClose={() => setActiveFindingModal(null)}
            />
          )}

          {/* Cartão mundial de obra (terreno), meta comercial ou resumo de caixa */}
          {worldCard && !managementOpen && (
            <WorldActionCard
              card={worldCard}
              management={snapshot.management}
              orders={snapshot.orders.filter(
                (order) =>
                  Math.floor(order.deadlineMin / 480) ===
                  Math.floor(snapshot.elapsedMin / 480)
              )}
              goodPacked={snapshot.goodPacked}
              dockUnlocked={unlockState.dockUnlocked}
              onExpand={handleExpandFactory}
              onBuildFacility={handleBuildFacility}
              onOpenDock={() => handleSelectEntity({ kind: 'dispatch_stock' })}
              onClose={() => setWorldCard(null)}
            />
          )}

          {/* Pop-up de autorização da diretoria (apenas para decisões relevantes acima da autonomia rotineira) */}
          {activeModalProposal && (
            <ProposalModal
              proposal={activeModalProposal}
              currentCash={snapshot.management.cash}
              pendingCount={allOpenProposals.length}
              onDecide={handleResolveProposal}
              onInspectTarget={(target) => {
                setForcedProposalId(null);
                handleSelectEntity(target);
              }}
            />
          )}

          {/* Painel administrativo completo preservado exclusivamente no modo auditor (?debug=1) */}
          {isAuditorMode && managementOpen && (
            <ManagementPanel
              management={snapshot.management}
              machines={snapshot.machines}
              elapsedMin={snapshot.elapsedMin}
              initialTab={managementTab}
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
              onStartProductResearch={handleStartProductResearch}
              onStartEquipmentTechResearch={handleStartEquipmentTechResearch}
              onGrantEmployeeRaise={handleGrantEmployeeRaise}
              onInspectEmployee={(employeeId) => {
                setManagementOpen(false);
                handleSelectEntity({ kind: 'employee', employeeId });
              }}
              onUpgradeMachine={handleUpgradeMachine}
              onBuyAuxMachine={handleBuyAuxMachine}
              onMaintainAuxMachine={handleMaintainAuxMachine}
              onBuySparePart={handleBuySparePart}
              onBuyWarehouseSupply={handleBuyWarehouseSupply}
              onRequestWarehouseInventoryAudit={handleRequestWarehouseInventoryAudit}
              onOpenWarehouse={() => {
                setManagementOpen(false);
                setSelectedEntity({ kind: 'raw_stock' });
              }}
              onBuySpecialTool={handleBuySpecialTool}
              onCreateMaintenanceCall={handleCreateMaintenanceCall}
              onAssignTicket={handleAssignTicket}
              onReprioritizeTicket={handleReprioritizeTicket}
              onApproveWorkaround={handleApproveWorkaround}
              onOutsourceTicket={handleOutsourceTicket}
              onVerifyMechanicService={handleVerifyMechanicService}
            />
          )}
        </>
      )}

      {/* Relatório final do turno */}
      {phase === 'gameover' && shiftReport && (
        <ShiftReportModal
          isAuditorMode={isAuditorMode}
          report={shiftReport}
          onRestart={handleNextDay}
          onNewCompany={handleStartShift}
        />
      )}
    </main>
  );
}
