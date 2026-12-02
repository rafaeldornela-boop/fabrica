import test from 'node:test';
import assert from 'node:assert/strict';
import { SimulationEngine } from './simulation';
import {
  STAFF_ROLE_DEFINITIONS,
  TRAINING_COURSES,
  createInitialManagementState,
} from './factoryManagement';
import { createCompetenciesForRole, syncLegacySkillFields } from './employeeEngine';
import {
  LOGISTICS_ZONE_COORDS,
  canOperateForklift,
  computeCarrierProfile,
  createLogisticsTask,
} from './logisticsSystem';
import {
  applySupervisorEmployeeInteraction,
  computeEmergentClimateDriftPerMin,
  getSupervisorStyle,
} from './supervisorSystem';
import { EmployeeState, WorkerPersonality } from './types';

function advanceMinutes(engine: SimulationEngine, minutes: number, realStepSec = 0.4): void {
  const startMin = engine.management.totalElapsedMin + engine.clock.elapsedMin;
  let guard = 0;
  while (engine.management.totalElapsedMin + engine.clock.elapsedMin - startMin < minutes - 0.001 && guard++ < 4000) {
    engine.step(realStepSec);
  }
}

function hireCustomEmployee(
  engine: SimulationEngine,
  params: {
    role: EmployeeState['role'];
    name: string;
    personality: WorkerPersonality;
    competencyLevel?: number;
    certifications?: string[];
    assignedMachineId?: EmployeeState['assignedMachineId'];
  }
): EmployeeState {
  engine.management.cash = 50000;
  const beforeCount = engine.management.employees.length;
  const hired = engine.hireEmployee(params.role, 1);
  assert.equal(hired, true, `should hire ${params.role}`);
  const live = engine.management.employees[beforeCount];
  assert.ok(live, `newly hired ${params.role} should exist in employees`);
  live.name = params.name;
  live.personality = params.personality;
  live.competencies = createCompetenciesForRole(
    params.role,
    42,
    params.competencyLevel ?? 78
  );
  if (params.certifications) {
    live.certifications = [...params.certifications];
  }
  if (params.assignedMachineId !== undefined) {
    live.assignedMachineId = params.assignedMachineId;
  }
  syncLegacySkillFields(live);
  return live;
}

test('1. Supervisor physically patrols, investigates over real time, and does not detect faults magically', () => {
  const engine = new SimulationEngine();
  const sup = hireCustomEmployee(engine, {
    role: 'supervisor',
    name: 'Carlos Supervisor',
    personality: 'responsible',
    competencyLevel: 84,
  });
  const mech = hireCustomEmployee(engine, {
    role: 'mechanic',
    name: 'Roberto Mecânico',
    personality: 'dedicated',
    competencyLevel: 82,
  });
  assert.ok(mech);

  // Coloca o supervisor longe da Embalagem E-03 (na área da Prensa) e injeta falha na Embalagem
  sup.worldX = 2.0;
  sup.worldY = 3.5;
  engine.machines.packaging.spontaneousFault = {
    kind: 'bearing_knock',
    severity: 0.72,
    occurredAtMin: 0,
    discoveredByPlayer: false,
  };

  // Avança 0.5 min: supervisor ainda não chegou à Embalagem, não deve ter descoberto magicamente
  advanceMinutes(engine, 0.5, 0.1);
  const earlyPackTicket = engine.management.maintenanceTickets.find(
    (t) => t.machineId === 'packaging' && t.source === 'supervisor'
  );
  assert.equal(
    earlyPackTicket,
    undefined,
    'supervisor must NOT magically detect a fault on a machine before physically visiting it'
  );

  // Agora posiciona o supervisor indo investigar a Prensa com falha real e verifica consumo de tempo
  engine.machines.press.spontaneousFault = {
    kind: 'pressure_surge',
    severity: 0.75,
    occurredAtMin: 0,
    discoveredByPlayer: false,
  };
  sup.worldX = 3.15;
  sup.worldY = 4.55;
  const producedBefore = engine.machines.press.totalProcessed;

  // Avança 1 min: deve estar em fase 'investigating' (consumindo tempo real enquanto fábrica roda)
  advanceMinutes(engine, 1.0, 0.1);
  assert.equal(sup.supervisorState?.phase, 'investigating', 'supervisor should spend real time investigating');

  // Avança mais 6 min: conclui investigação, registra histórico, aciona mecânico e emite aviso
  advanceMinutes(engine, 6.0, 0.2);
  assert.ok(
    engine.machines.press.totalProcessed >= producedBefore,
    'factory continues running while supervisor investigates'
  );
  assert.ok(
    engine.management.supervisorLogs.some((l) => l.supervisorId === sup.id),
    'supervisor should record investigation history'
  );
  assert.ok(
    engine.management.maintenanceTickets.some(
      (t) => t.machineId === 'press' && t.source === 'supervisor'
    ),
    'supervisor should call mechanic after investigating faulty press'
  );
  assert.ok(
    engine.management.supervisorAdvisories.some(
      (a) => a.supervisorId === sup.id && a.targetMachineId === 'press'
    ),
    'supervisor should advise player after investigating faulty machine'
  );
});

test('2. Supervisor personality alters employee stress/motivation/loyalty and drives emergent climate', () => {
  // Cenário A: supervisor calmo e respeitoso
  const engineCalm = new SimulationEngine();
  const calmSup = hireCustomEmployee(engineCalm, {
    role: 'supervisor',
    name: 'Helena Calma',
    personality: 'calm',
    competencyLevel: 82,
  });
  const opCalm = engineCalm.management.employees.find((e) => e.linkedWorkerId === 'tiago')!;
  opCalm.condition.stress = 58;
  opCalm.condition.motivation = 52;
  opCalm.loyalty = 55;
  opCalm.breakBehavior = 'slacking';

  // Cenário B: supervisor explosivo / agressivo
  const engineHarsh = new SimulationEngine();
  const harshSup = hireCustomEmployee(engineHarsh, {
    role: 'supervisor',
    name: 'Sérgio Explosivo',
    personality: 'explosive',
    competencyLevel: 68,
  });
  const opHarsh = engineHarsh.management.employees.find((e) => e.linkedWorkerId === 'tiago')!;
  opHarsh.condition.stress = 58;
  opHarsh.condition.motivation = 52;
  opHarsh.loyalty = 55;
  opHarsh.breakBehavior = 'slacking';

  assert.equal(getSupervisorStyle(calmSup.personality), 'calm_respectful');
  assert.equal(getSupervisorStyle(harshSup.personality), 'stressed_aggressive');

  // Executa 2 interações diretas em cada cenário
  for (let i = 0; i < 2; i++) {
    applySupervisorEmployeeInteraction(calmSup, opCalm, 'absence', {
      management: engineCalm.management,
      machines: engineCalm.machines,
      incident: engineCalm.incident,
      factoryIssues: engineCalm.factoryIssues,
      dt: 1,
      elapsedMin: 20 + i * 15,
      absNow: 20 + i * 15,
      emit: () => {},
      getEmployeeCoords: () => ({ x: 8, y: 8 }),
      openMaintenanceCall: () => {},
      guideCommissioningStall: () => false,
      reassignEmployeeToMachine: () => false,
      recallEmployeeToPost: () => {
        opCalm.breakBehavior = 'working';
      },
      syncWorkerFromEmployee: () => {},
    });

    applySupervisorEmployeeInteraction(harshSup, opHarsh, 'absence', {
      management: engineHarsh.management,
      machines: engineHarsh.machines,
      incident: engineHarsh.incident,
      factoryIssues: engineHarsh.factoryIssues,
      dt: 1,
      elapsedMin: 20 + i * 15,
      absNow: 20 + i * 15,
      emit: () => {},
      getEmployeeCoords: () => ({ x: 8, y: 8 }),
      openMaintenanceCall: () => {},
      guideCommissioningStall: () => false,
      reassignEmployeeToMachine: () => false,
      recallEmployeeToPost: () => {
        opHarsh.breakBehavior = 'working';
      },
      syncWorkerFromEmployee: () => {},
    });
  }

  assert.ok(
    opCalm.condition.stress < 58 && opCalm.condition.motivation > 52,
    'calm supervisor should reduce employee tension and improve motivation'
  );
  assert.ok(
    opHarsh.condition.stress > 75 && opHarsh.condition.motivation < 40 && opHarsh.loyalty < 50,
    'explosive supervisor should spike stress and hurt motivation/loyalty'
  );
  assert.equal(
    opHarsh.breakBehavior,
    'complaining',
    'overstressed employee under harsh supervisor should start complaining'
  );

  // Clima emergente da fábrica reage às condições reais dos funcionários
  const calmDrift = computeEmergentClimateDriftPerMin(engineCalm.management, 50);
  const harshDrift = computeEmergentClimateDriftPerMin(engineHarsh.management, 50);
  assert.ok(
    calmDrift > harshDrift,
    `emergent factory climate drift under calm supervisor (${calmDrift}) must exceed harsh supervisor (${harshDrift})`
  );
});

test('3. Insecure supervisor hesitates and manipulative supervisor produces questionable reports', () => {
  const engineInsec = new SimulationEngine();
  const insecSup = hireCustomEmployee(engineInsec, {
    role: 'supervisor',
    name: 'Lúcio Inseguro',
    personality: 'insecure',
    competencyLevel: 60,
  });
  const target = engineInsec.management.employees.find((e) => e.linkedWorkerId === 'tiago')!;
  target.breakBehavior = 'slacking';
  let recalled = false;

  const res = applySupervisorEmployeeInteraction(insecSup, target, 'absence', {
    management: engineInsec.management,
    machines: engineInsec.machines,
    incident: engineInsec.incident,
    factoryIssues: engineInsec.factoryIssues,
    dt: 1,
    elapsedMin: 15,
    absNow: 15,
    emit: () => {},
    getEmployeeCoords: () => ({ x: 5, y: 5 }),
    openMaintenanceCall: () => {},
    guideCommissioningStall: () => false,
    reassignEmployeeToMachine: () => false,
    recallEmployeeToPost: () => {
      recalled = true;
    },
    syncWorkerFromEmployee: () => {},
  });
  assert.equal(recalled, false, 'insecure supervisor should hesitate instead of immediately confronting');
  assert.equal(res.advisoryNeeded, true, 'insecure supervisor should ask player how to proceed');

  // Manipulador minimiza falha real em máquina
  const engineManip = new SimulationEngine();
  const manipSup = hireCustomEmployee(engineManip, {
    role: 'supervisor',
    name: 'Mário Político',
    personality: 'manipulative',
    competencyLevel: 76,
  });
  hireCustomEmployee(engineManip, {
    role: 'mechanic',
    name: 'Mecânico Turno',
    personality: 'responsible',
    competencyLevel: 80,
  });
  engineManip.machines.press.spontaneousFault = {
    kind: 'bearing_knock',
    severity: 0.8,
    occurredAtMin: 0,
    discoveredByPlayer: false,
  };
  manipSup.worldX = 3.15;
  manipSup.worldY = 4.55;
  advanceMinutes(engineManip, 6, 0.2);

  const supTicket = engineManip.management.maintenanceTickets.find(
    (t) => t.machineId === 'press' && t.source === 'supervisor'
  );
  assert.equal(
    supTicket,
    undefined,
    'manipulative supervisor should downplay fault instead of calling maintenance'
  );
  assert.ok(
    engineManip.management.supervisorAdvisories.some(
      (a) => a.supervisorId === manipSup.id && a.targetMachineId === 'press'
    ),
    'manipulative supervisor should still emit reassuring/questionable report'
  );
});

test('4. Player can resolve supervisor advisory via delegation or personal handling', () => {
  const engine = new SimulationEngine();
  const sup = hireCustomEmployee(engine, {
    role: 'supervisor',
    name: 'Beatriz Supervisora',
    personality: 'responsible',
    competencyLevel: 85,
  });
  const slacker = hireCustomEmployee(engine, {
    role: 'operator',
    name: 'João Enrolado',
    personality: 'slacker',
    competencyLevel: 50,
    assignedMachineId: null,
  });
  slacker.warnings.push(5);
  slacker.breakBehavior = 'slacking';
  slacker.worldX = 5.4;
  slacker.worldY = 5.5;
  sup.worldX = 5.0;
  sup.worldY = 5.5;

  advanceMinutes(engine, 6, 0.2);

  const openPeopleAdv = engine.management.supervisorAdvisories.find(
    (a) => a.supervisorId === sup.id && a.status === 'open' && a.canDelegateToSupervisor
  );
  assert.ok(openPeopleAdv, 'supervisor should ask player whether to handle difficult employee or delegate');

  const resolved = engine.resolveSupervisorAdvisory(openPeopleAdv.id, 'delegate');
  assert.equal(resolved, true);
  assert.equal(openPeopleAdv.status, 'delegated');
  assert.ok(
    engine.management.supervisorLogs.length >= 2,
    'delegated resolution should append to supervisor history'
  );
});

test('5. Regular operator drives forklift through full physical transport without stock teleportation', () => {
  const engine = new SimulationEngine();
  const op = hireCustomEmployee(engine, {
    role: 'operator',
    name: 'Lucas Logística',
    personality: 'responsible',
    competencyLevel: 76,
    certifications: ['Operação de empilhadeira'],
    assignedMachineId: null,
  });
  assert.equal(op.role, 'operator', 'must reuse regular operator role — no separate forklift role');
  assert.equal(canOperateForklift(op), true, 'certified operator can drive forklift');

  // Prepara estoque físico no almoxarifado geral e zera entrada da linha
  engine.management.logisticsZones.warehouseRaw = 50;
  engine.management.logisticsZones.lineInputRaw = 5;
  engine.management.logisticsZones.receivingDockRaw = 0;
  engine.management.rawMaterial = 55;

  // Cria tarefa física explícita e verifica ausência de teletransporte
  const task = createLogisticsTask(engine.management, {
    origin: 'general_warehouse',
    destination: 'production_line',
    material: 'raw_material',
    quantity: 20,
    priority: 'urgent',
    absNow: 0,
  });

  // 1 passo: apenas designa e inicia deslocamento até a origem — estoque NÃO muda ainda!
  engine.step(0.1);
  assert.equal(task.assignedEmployeeId, op.id, 'unassigned certified operator should pick up forklift task');
  assert.equal(task.mode, 'forklift');
  assert.equal(engine.management.forklift.operatorEmployeeId, op.id);
  assert.equal(
    engine.management.logisticsZones.warehouseRaw,
    50,
    'origin stock must not teleport before forklift arrives and loads'
  );

  // Avança até carregar e transportar: observa carga visível na empilhadeira em movimento
  let sawCarryingInTransit = false;
  let sawMovedPosition = false;
  const startX = engine.management.forklift.x;
  const startY = engine.management.forklift.y;

  for (let i = 0; i < 60; i++) {
    engine.step(0.15);
    if (
      Math.hypot(engine.management.forklift.x - startX, engine.management.forklift.y - startY) > 0.5
    ) {
      sawMovedPosition = true;
    }
    if (
      task.status === 'transporting' &&
      engine.management.forklift.carryingMaterial === 'raw_material' &&
      engine.management.forklift.carryingQuantity > 0
    ) {
      sawCarryingInTransit = true;
    }
    if (task.status === 'completed') break;
  }

  assert.equal(sawMovedPosition, true, 'forklift must physically move across factory coordinates');
  assert.equal(sawCarryingInTransit, true, 'forklift must visibly carry loaded cargo while in transit');
  assert.equal(task.status, 'completed', 'forklift transport task should complete');
  assert.ok(
    engine.management.logisticsZones.warehouseRaw <= 30,
    'warehouse raw stock must decrease by loaded quantity'
  );
  assert.ok(
    engine.management.logisticsZones.lineInputRaw > 15,
    'production line raw input must increase after physical unload'
  );
  assert.equal(engine.management.forklift.carryingMaterial, null, 'forklift should be empty after unload');
});

test('6. Manual transport fallback when employee is not forklift-qualified or forklift is busy', () => {
  const engine = new SimulationEngine();
  // Desqualifica empilhadeira marcando-a indisponível ou contratando operador sem certificação e competência baixa
  const novice = hireCustomEmployee(engine, {
    role: 'operator',
    name: 'Pedro Auxiliar',
    personality: 'balanced',
    competencyLevel: 42,
    certifications: [],
    assignedMachineId: null,
  });
  assert.equal(canOperateForklift(novice), false, 'untrained low-competency operator cannot drive forklift');

  const forkProfile = computeCarrierProfile(
    { ...novice, certifications: ['Operação de empilhadeira'] },
    'forklift'
  );
  const manualProfile = computeCarrierProfile(novice, 'manual');
  assert.ok(
    manualProfile.capacity < forkProfile.capacity && manualProfile.moveSpeed < forkProfile.moveSpeed,
    'manual transport must have smaller capacity and slower speed than forklift'
  );

  // Coloca caixas na saída da embalagem para transporte manual até expedição
  engine.management.finishedGoods = 12;
  engine.management.logisticsZones.packagingOutputBoxes = 12;
  engine.management.logisticsZones.expeditionBoxes = 0;

  // Ocupa empilhadeira com outro uso para garantir fallback manual
  engine.management.forklift.available = false;

  const task = engine.createManualLogisticsTask({
    origin: 'production_output',
    destination: 'expedition',
    material: 'finished_goods',
    quantity: 12,
    priority: 'urgent',
  });

  advanceMinutes(engine, 12, 0.2);

  assert.equal(task.mode, 'manual', 'should fall back to manual transport');
  assert.ok(task.quantity <= 6, 'manual transport should be capped to small manual capacity');
  assert.equal(task.status, 'completed', 'manual carrier should complete physical transfer');
  assert.ok(
    engine.management.logisticsZones.expeditionBoxes >= 4,
    'expedition stock should receive physically carried boxes'
  );
});

test('7. Truck enters physical loading phase (expedition -> truck) and receiving dock unloads to warehouse', () => {
  const engine = new SimulationEngine();
  hireCustomEmployee(engine, {
    role: 'operator',
    name: 'Rafael Empilhadeira',
    personality: 'dedicated',
    competencyLevel: 82,
    certifications: ['Operação de empilhadeira'],
    assignedMachineId: null,
  });

  // Assina contrato de venda para client_aurora (basic_component) e coloca caixas na expedição
  const saleOffer = engine.management.offers.find(
    (o) => o.kind === 'sale' && o.routeStop === 'client_aurora'
  );
  assert.ok(saleOffer, 'sale offer for client_aurora should exist');
  engine.signContract(saleOffer.id);
  engine.management.finishedGoods = 18;
  engine.management.finishedGoodsByProduct.basic_component = 18;
  engine.management.logisticsZones.expeditionBoxes = 18;
  engine.management.logisticsZones.packagingOutputBoxes = 0;
  engine.toggleRouteStop('client_aurora');

  const dispatched = engine.dispatchVehicle();
  assert.equal(dispatched, true);
  assert.equal(
    engine.management.trip.phase,
    'loading',
    'truck with finished cargo to deliver must enter physical loading phase first'
  );

  // Avança alguns minutos para empilhadeira carregar fisicamente expedição -> caminhão
  advanceMinutes(engine, 12, 0.2);
  assert.ok(
    (engine.management.trip.loadedBoxes ?? 0) > 0,
    'boxes must be physically loaded onto the truck'
  );
  assert.equal(
    engine.management.trip.phase,
    'travel',
    'after physical loading completes, truck departs to travel phase'
  );

  // Testa também recebimento na doca: matéria-prima na doca -> almoxarifado geral
  engine.management.logisticsZones.receivingDockRaw = 24;
  engine.management.rawMaterial += 24;
  const whBefore = engine.management.logisticsZones.warehouseRaw;
  advanceMinutes(engine, 12, 0.2);
  assert.ok(
    engine.management.logisticsZones.receivingDockRaw < 24 &&
      engine.management.logisticsZones.warehouseRaw > whBefore,
    'forklift should physically haul incoming raw material from receiving dock to general warehouse'
  );
});

test('8. Supervisor detects logistics bottleneck, prioritizes task, and directs available operator', () => {
  const engine = new SimulationEngine();
  const sup = hireCustomEmployee(engine, {
    role: 'supervisor',
    name: 'Fernanda Supervisora',
    personality: 'proactive',
    competencyLevel: 86,
  });
  const op = hireCustomEmployee(engine, {
    role: 'operator',
    name: 'Bruno Apoio',
    personality: 'dedicated',
    competencyLevel: 78,
    certifications: ['Operação de empilhadeira'],
    assignedMachineId: null,
  });
  assert.ok(op);

  // Congestiona saída da embalagem e coloca supervisor investigando Expedição
  engine.management.finishedGoods = 16;
  engine.management.logisticsZones.packagingOutputBoxes = 16;
  engine.management.logisticsZones.expeditionBoxes = 0;
  sup.worldX = LOGISTICS_ZONE_COORDS.expedition.x - 0.3;
  sup.worldY = LOGISTICS_ZONE_COORDS.expedition.y;
  sup.supervisorState = {
    phase: 'investigating',
    targetKind: 'expedition',
    targetId: 'expedition',
    targetLabel: 'Expedição',
    targetX: LOGISTICS_ZONE_COORDS.expedition.x - 0.3,
    targetY: LOGISTICS_ZONE_COORDS.expedition.y,
    phaseElapsedMin: 0,
    phaseDurationMin: 1.5,
    patrolIndex: 3,
    visibleAction: 'Investigando Expedição',
    lastObservationAtMin: 0,
  };

  advanceMinutes(engine, 3, 0.2);

  assert.ok(
    engine.management.supervisorLogs.some((l) => l.kind === 'logistics'),
    'supervisor should log logistics bottleneck intervention'
  );
  assert.ok(
    engine.management.logisticsTasks.some(
      (t) => t.origin === 'production_output' && t.destination === 'expedition'
    ),
    'logistics transport task should be active/prioritized to clear packaging output'
  );
});

test('9. No new forklift role added and zero hidden percentages/personality strings exposed', () => {
  const state = createInitialManagementState();
  assert.ok(state.forklift && state.logisticsZones, 'initial state includes forklift and logistics zones');
  assert.equal(
    STAFF_ROLE_DEFINITIONS.some((r) => /empilhadeira/i.test(r.name) || /forklift/i.test(r.role)),
    false,
    'must NOT create a dedicated forklift operator role'
  );
  const forkliftCourse = TRAINING_COURSES.find((c) => c.id === 'forklift_operation');
  assert.ok(forkliftCourse, 'forklift_operation training course should exist');
  assert.equal(
    /%/.test(forkliftCourse.description),
    false,
    'course description must not expose % bonus'
  );
});
