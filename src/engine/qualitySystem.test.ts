import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SimulationEngine } from './simulation';
import {
  applyDeliveryQualityImpact,
  applyQAOperatorInteraction,
  AreaQualitySignals,
  buildCauseHypotheses,
  evaluateQACompetencyProfile,
  evaluateSampleInspection,
  gatherAreaQualitySignals,
  generateOperatorStatement,
  getQAStyle,
  handleSupervisorQAEscalation,
  QA_AREA_LABELS,
  QA_CAUSE_LABELS,
  QA_OUTCOME_LABELS,
  reportQualityAnomalyToQA,
  resolveQAInspectionByPlayer,
  scheduleQAFollowUpAfterCorrection,
} from './qualitySystem';
import { ROLE_COMPETENCY_WEIGHTS } from './employeeEngine';
import { EmployeeState, QAInspectionRecord, QASupervisorEscalation } from './types';

function advanceGameMinutes(engine: SimulationEngine, minutes: number): void {
  const start = engine.clock.elapsedMin;
  let guard = 0;
  while (engine.clock.elapsedMin - start < minutes && guard < 20000) {
    engine.step(0.4);
    guard += 1;
  }
}

function hireRole(engine: SimulationEngine, role: EmployeeState['role']): EmployeeState {
  const before = engine.management.employees.length;
  const ok = engine.hireEmployee(role, 1);
  assert.equal(ok, true, `esperava conseguir contratar ${role} no turno 1`);
  const hired = engine.management.employees[before];
  assert.ok(hired, `funcionário ${role} não encontrado após contratação`);
  return hired;
}

describe('Sistema de Qualidade (QA) Integrado', () => {
  it('permite contratar QA no Dia 1 e utiliza competências centrais sem atributo paralelo', () => {
    const engine = new SimulationEngine();
    const qa = hireRole(engine, 'quality');

    assert.equal(qa.role, 'quality');
    assert.ok(qa.competencies, 'QA deve usar o mapa central de competências');
    const weights = ROLE_COMPETENCY_WEIGHTS.quality;
    assert.ok((weights.quality ?? 0) > 0);
    assert.ok((weights.analysis ?? 0) > 0);
    assert.ok((weights.technical_knowledge ?? 0) > 0);
    assert.ok((weights.organization ?? 0) > 0);
    assert.ok((weights.communication ?? 0) > 0);
    assert.ok((weights.leadership ?? 0) > 0);

    // Perfil de QA altamente competente vs iniciante
    const expert: EmployeeState = {
      ...qa,
      experienceYears: 8,
      competencies: {
        ...qa.competencies,
        quality: 92,
        analysis: 90,
        technical_knowledge: 88,
        organization: 86,
        communication: 84,
        leadership: 80,
      },
    };
    const novice: EmployeeState = {
      ...qa,
      experienceYears: 0.4,
      competencies: {
        ...qa.competencies,
        quality: 28,
        analysis: 30,
        technical_knowledge: 26,
        organization: 32,
        communication: 30,
        leadership: 25,
      },
    };

    const expertProfile = evaluateQACompetencyProfile(expert, false);
    const noviceProfile = evaluateQACompetencyProfile(novice, false);
    const expertLabProfile = evaluateQACompetencyProfile(expert, true);

    assert.ok(expertProfile.overallDetectionScore > noviceProfile.overallDetectionScore);
    assert.ok(expertProfile.misreadRisk < noviceProfile.misreadRisk);
    assert.ok(expertProfile.speedFactor > noviceProfile.speedFactor);
    assert.ok(expertLabProfile.misreadRisk <= expertProfile.misreadRisk);
  });

  it('caminha fisicamente e percorre o fluxo completo OBSERVAR → COLETAR → INSPECIONAR → INTERPRETAR → DECIDIR → REGISTRAR', () => {
    const engine = new SimulationEngine();
    const qa = hireRole(engine, 'quality');
    qa.personality = 'meticulous'; // rigoroso sempre conversa com operador e percorre todas as etapas
    qa.worldX = 9.48;
    qa.worldY = 7.75;

    const seenPhases = new Set<string>();
    const seenStages = new Set<string>();
    const startX = qa.worldX;
    let movedDistance = 0;

    for (let i = 0; i < 450; i += 1) {
      const prevX = qa.worldX ?? startX;
      const prevY = qa.worldY ?? 7.75;
      engine.step(0.4);
      if (qa.qaState) {
        seenPhases.add(qa.qaState.phase);
        seenStages.add(qa.qaState.stage);
      }
      movedDistance += Math.hypot((qa.worldX ?? prevX) - prevX, (qa.worldY ?? prevY) - prevY);
      if (engine.management.qaInspections.length >= 2) break;
    }

    assert.ok(movedDistance > 1.2, `QA deveria caminhar fisicamente pela planta, andou ${movedDistance}`);
    assert.ok(seenPhases.has('walking'), 'deve passar por walking');
    assert.ok(seenPhases.has('collecting_sample'), 'deve passar por collecting_sample');
    assert.ok(seenPhases.has('inspecting'), 'deve passar por inspecting');
    assert.ok(seenPhases.has('recording'), 'deve passar por recording');
    assert.ok(seenStages.has('observe'));
    assert.ok(seenStages.has('collect_sample'));
    assert.ok(seenStages.has('inspect'));
    assert.ok(seenStages.has('record'));
    assert.ok(engine.management.qaInspections.length >= 1, 'deve registrar inspeção no histórico');
  });

  it('detecta defeitos reais (evidente, sutil, variação, máquina, operacional) e diferencia de lote conforme', () => {
    const engine = new SimulationEngine();
    const qa = hireRole(engine, 'quality');
    qa.personality = 'meticulous';
    qa.experienceYears = 9;
    qa.competencies = {
      ...qa.competencies,
      quality: 96,
      analysis: 95,
      technical_knowledge: 94,
      organization: 92,
      communication: 90,
      leadership: 86,
    };

    const op = engine.management.employees.find((e) => e.assignedMachineId === 'packaging')!;
    const cleanSignals: AreaQualitySignals = {
      area: 'packaging',
      machineId: 'packaging',
      evidentDefect: false,
      subtleDefect: false,
      variation: false,
      defectCountEstimate: 0,
      machineIssueSignal: false,
      operationalIssueSignal: false,
      rawMaterialSignal: false,
      maintenanceRecent: false,
      commissioningPending: false,
      logisticsCongestion: false,
      trainingGap: false,
      priorNonConformingOnArea: 0,
    };
    const cleanTestimony = generateOperatorStatement(op, 'packaging', false, false, 11);
    const cleanRes = evaluateSampleInspection({
      qa,
      signals: cleanSignals,
      operator: op,
      testimony: cleanTestimony,
      calibratedLab: true,
      seed: 101,
    });
    assert.equal(cleanRes.outcome, 'conforming');
    assert.equal(cleanRes.trueDefectPresent, false);

    // Defeito evidente na Embalagem
    engine.factoryIssues.packagingSealDefects = 4;
    engine.machines.packaging.wear = 74;
    const defectSignals = gatherAreaQualitySignals(
      'packaging',
      engine.management,
      engine.machines,
      engine.incident,
      engine.factoryIssues,
      op
    );
    assert.equal(defectSignals.evidentDefect, true);
    const defectRes = evaluateSampleInspection({
      qa,
      signals: defectSignals,
      operator: op,
      testimony: { statement: 'A fita está soltando nas caixas.', quality: 'accurate' },
      calibratedLab: true,
      seed: 202,
    });
    assert.notEqual(defectRes.outcome, 'conforming');
    assert.equal(defectRes.trueDefectPresent, true);
    assert.ok(defectRes.defectCount >= 1);
  });

  it('simula erro de interpretação (falso positivo e falso negativo) conforme competência, personalidade e relato', () => {
    const engine = new SimulationEngine();
    const op = engine.management.employees.find((e) => e.assignedMachineId === 'press')!;

    // QA inexperiente + inseguro + relato exagerado -> gera falso positivo em lote conforme
    const nervousNovice = hireRole(engine, 'quality');
    nervousNovice.personality = 'insecure';
    nervousNovice.experienceYears = 0.2;
    nervousNovice.competencies = {
      ...nervousNovice.competencies,
      quality: 22,
      analysis: 20,
      technical_knowledge: 24,
      organization: 25,
      communication: 25,
      leadership: 20,
    };

    const cleanSignals: AreaQualitySignals = {
      area: 'press',
      machineId: 'press',
      evidentDefect: false,
      subtleDefect: false,
      variation: false,
      defectCountEstimate: 0,
      machineIssueSignal: false,
      operationalIssueSignal: false,
      rawMaterialSignal: false,
      maintenanceRecent: false,
      commissioningPending: false,
      logisticsCongestion: false,
      trainingGap: false,
      priorNonConformingOnArea: 0,
    };

    let falsePositives = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      const res = evaluateSampleInspection({
        qa: nervousNovice,
        signals: cleanSignals,
        operator: op,
        testimony: { statement: 'Acho que estragou tudo aqui!', quality: 'exaggerated' },
        calibratedLab: false,
        seed,
      });
      if (!res.trueDefectPresent && res.outcome !== 'conforming' && res.misinterpreted) {
        falsePositives += 1;
      }
    }
    assert.ok(falsePositives >= 1, 'QA inexperiente e inseguro deve gerar falsos positivos em parte das amostras');

    // QA relaxado + baixa competência diante de defeito sutil + relato enganoso -> gera falso negativo
    const relaxedNovice = hireRole(engine, 'quality');
    relaxedNovice.personality = 'slacker';
    relaxedNovice.experienceYears = 0.3;
    relaxedNovice.competencies = {
      ...relaxedNovice.competencies,
      quality: 24,
      analysis: 22,
      technical_knowledge: 22,
      organization: 20,
      communication: 28,
      leadership: 20,
    };

    const subtleSignals: AreaQualitySignals = {
      ...cleanSignals,
      subtleDefect: true,
      defectCountEstimate: 2,
    };

    let falseNegatives = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      const res = evaluateSampleInspection({
        qa: relaxedNovice,
        signals: subtleSignals,
        operator: op,
        testimony: { statement: 'Tá tudo normal, passou sem problema.', quality: 'mistaken' },
        calibratedLab: false,
        seed,
      });
      if (res.trueDefectPresent && res.outcome === 'conforming' && res.misinterpreted) {
        falseNegatives += 1;
      }
    }
    assert.ok(falseNegatives >= 1, 'QA relaxado e inexperiente deve deixar passar defeito sutil (falso negativo)');
  });

  it('diferencia estilos de personalidade do QA (rigoroso, relaxado, inseguro, autoritário, equilibrado) na interação com operador', () => {
    assert.equal(getQAStyle('meticulous'), 'rigorous');
    assert.equal(getQAStyle('slacker'), 'relaxed');
    assert.equal(getQAStyle('insecure'), 'insecure');
    assert.equal(getQAStyle('explosive'), 'authoritarian');
    assert.equal(getQAStyle('balanced'), 'balanced');

    const engine = new SimulationEngine();
    const qaAuth = hireRole(engine, 'quality');
    qaAuth.personality = 'explosive';
    const qaBal = hireRole(engine, 'quality');
    qaBal.personality = 'collaborative';

    const op1 = engine.management.employees.find((e) => e.assignedMachineId === 'press')!;
    const op2 = engine.management.employees.find((e) => e.assignedMachineId === 'assembly')!;
    op1.condition.stress = 30;
    op2.condition.stress = 30;

    applyQAOperatorInteraction(qaAuth, op1, 'evident_defect', 100, () => {});
    applyQAOperatorInteraction(qaBal, op2, 'evident_defect', 100, () => {});

    assert.ok(
      op1.condition.stress > op2.condition.stress,
      `QA autoritário deve elevar mais o estresse do operador (${op1.condition.stress} vs ${op2.condition.stress})`
    );
    assert.ok(op1.activeBubble?.text.length);
    assert.ok(qaAuth.activeBubble?.text.length);
  });

  it('gera hipóteses de causa raiz múltiplas sem revelar magicamente a causa oculta', () => {
    const engine = new SimulationEngine();
    const qa = hireRole(engine, 'quality');
    const op = engine.management.employees.find((e) => e.assignedMachineId === 'press')!;
    qa.competencies = {
      ...qa.competencies,
      analysis: 85,
      technical_knowledge: 84,
      quality: 86,
    };
    const signals: AreaQualitySignals = {
      area: 'press',
      machineId: 'press',
      evidentDefect: true,
      subtleDefect: false,
      variation: true,
      defectCountEstimate: 3,
      machineIssueSignal: true,
      operationalIssueSignal: true,
      rawMaterialSignal: true,
      maintenanceRecent: true,
      commissioningPending: true,
      logisticsCongestion: false,
      trainingGap: true,
      priorNonConformingOnArea: 2,
    };
    const hypotheses = buildCauseHypotheses(
      signals,
      op,
      'A peça começou a variar depois do último ajuste.',
      qa
    );

    assert.ok(hypotheses.length >= 2 && hypotheses.length <= 4);
    for (const h of hypotheses) {
      assert.ok(QA_CAUSE_LABELS[h.kind], `hipótese ${h.kind} deve ter rótulo legível`);
      assert.ok(h.evidenceNote.length > 5);
      assert.equal(h.evidenceNote.includes('%'), false);
    }
  });

  it('produz consequências reais: quarentena, retrabalho pago, descarte e impacto de defeito escapado na entrega ao cliente', () => {
    const engine = new SimulationEngine();
    const qa = hireRole(engine, 'quality');
    engine.management.finishedGoods = 20;
    engine.management.logisticsZones.expeditionBoxes = 20;
    engine.management.finishedGoodsByProduct[engine.management.currentProduct] = 20;
    engine.management.qaMetrics.quarantinedBoxes = 4;

    const recRework: QAInspectionRecord = {
      id: 'QAR-TEST-1',
      timeMin: 30,
      dateLabel: 'Dia 1 · 08:30',
      inspectorId: qa.id,
      inspectorName: qa.name,
      area: 'packaging',
      areaLabel: QA_AREA_LABELS.packaging,
      machineId: 'packaging',
      productId: engine.management.currentProduct,
      productName: 'Componente Básico',
      lotCode: 'LOTE-D1-001',
      sampleSize: 5,
      outcome: 'evident_defect',
      problemSummary: 'Aderência irregular de fita na selagem.',
      hypotheses: [{ kind: 'machine', evidenceNote: 'Desgaste no cabeçote selador.' }],
      decision: 'quarantined_rework',
      actionTaken: 'Lote retido em quarentena',
      followUpOutcome: null,
      quarantinedCount: 3,
      reworkCount: 0,
      scrapCount: 0,
      status: 'open',
      trueDefectPresent: true,
      misinterpreted: false,
    };
    engine.management.qaInspections.push(recRework);

    const cashBefore = engine.management.cash;
    const stockBefore = engine.management.finishedGoods;
    const okRework = resolveQAInspectionByPlayer(engine.management, recRework.id, 'rework', {
      elapsedMin: 35,
      absNow: 35,
      chargeQualityCost: (_desc, amt) => {
        engine.management.cash -= amt;
      },
      emit: () => {},
    });
    assert.equal(okRework, true);
    assert.ok(engine.management.cash < cashBefore, 'retrabalho deve cobrar custo real no caixa');
    assert.equal(engine.management.finishedGoods, stockBefore + 3, 'retrabalho recupera peças da quarentena');
    assert.equal(engine.management.qaMetrics.reworkedBoxes, 3);
    assert.equal(recRework.status, 'resolved');
    assert.ok(recRework.followUpOutcome);

    // Defeitos que escaparam do QA causam reclamação, abatimento financeiro, devolução e perda de reputação
    engine.management.qaMetrics.escapedDefectiveBoxes = 5;
    const repBefore = engine.management.reputation;
    const satBefore = engine.management.qaMetrics.customerSatisfaction;
    const deliveryImpact = applyDeliveryQualityImpact(engine.management, 10, 120, 'Cliente Alfa');
    assert.ok(deliveryImpact.defectiveDelivered > 0);
    assert.ok(deliveryImpact.claimDeduction > 0);
    assert.ok(engine.management.qaMetrics.customerComplaints >= 1);
    assert.ok(engine.management.qaMetrics.customerReturnsBoxes > 0);
    assert.ok(engine.management.reputation < repBefore);
    assert.ok(engine.management.qaMetrics.customerSatisfaction < satBefore);
  });

  it('integra de forma emergente Operador → QA → Supervisor → Manutenção (defeito real) e parada desnecessária em falso positivo', () => {
    const engine = new SimulationEngine();
    const qa = hireRole(engine, 'quality');
    const sup = hireRole(engine, 'supervisor');
    const mech = hireRole(engine, 'mechanic');
    assert.ok(mech);

    // 1) Fluxo de defeito REAL: operador reporta anomalia -> QA recebe chamado -> escalona ao Supervisor -> Supervisor confirma e aciona mecânico
    const op = engine.management.employees.find((e) => e.assignedMachineId === 'packaging')!;
    const reported = reportQualityAnomalyToQA(engine.management, {
      area: 'packaging',
      machineId: 'packaging',
      callerEmployeeId: op.id,
      callerName: op.name,
      message: 'Caixas saindo mal seladas na E-03.',
      urgent: true,
      absNow: 20,
    });
    assert.ok(reported, 'operador deve abrir chamado para o QA');

    const realRecord: QAInspectionRecord = {
      id: 'QAR-REAL-1',
      timeMin: 25,
      dateLabel: 'Dia 1 · 08:25',
      inspectorId: qa.id,
      inspectorName: qa.name,
      area: 'packaging',
      areaLabel: QA_AREA_LABELS.packaging,
      machineId: 'packaging',
      productId: engine.management.currentProduct,
      productName: 'Componente Básico',
      lotCode: 'LOTE-D1-010',
      sampleSize: 6,
      involvedEmployeeId: op.id,
      involvedEmployeeName: op.name,
      outcome: 'possible_machine_issue',
      problemSummary: 'Selagem irregular com falha no cabeçote.',
      hypotheses: [{ kind: 'machine', evidenceNote: 'Desalinhamento do cabeçote de fita.' }],
      decision: 'called_supervisor',
      actionTaken: 'Supervisor chamado para conferência',
      followUpOutcome: null,
      quarantinedCount: 2,
      reworkCount: 0,
      scrapCount: 0,
      status: 'awaiting_supervisor',
      trueDefectPresent: true,
      misinterpreted: false,
    };
    engine.management.qaInspections.push(realRecord);

    const realEsc: QASupervisorEscalation = {
      id: 'QAE-REAL-1',
      createdAtMin: 25,
      qaEmployeeId: qa.id,
      qaEmployeeName: qa.name,
      recordId: realRecord.id,
      area: 'packaging',
      machineId: 'packaging',
      summary: realRecord.problemSummary,
      status: 'supervisor_checking',
      trustedWithoutCheck: false,
    };
    engine.management.qaEscalations.push(realEsc);

    let maintOpened = 0;
    const realOutcome = handleSupervisorQAEscalation(sup, realEsc, {
      management: engine.management,
      machines: engine.machines,
      elapsedMin: 28,
      absNow: 28,
      emit: () => {},
      openMaintenanceCall: () => {
        maintOpened += 1;
      },
      pauseMachineForVerification: () => {},
      syncWorkerFromEmployee: () => {},
    });

    assert.equal(realEsc.status, 'confirmed_action');
    assert.equal(realOutcome.falseAlarmDiscovered, false);
    assert.equal(maintOpened, 1, 'supervisor deve acionar manutenção ao confirmar defeito de máquina');
    assert.equal(realRecord.status, 'resolved');

    // 2) Fluxo de FALSO POSITIVO: QA interpreta errado -> Supervisor confia sem checar fundo -> pausa produção desnecessariamente -> descobre depois que era lote conforme
    const falseRecord: QAInspectionRecord = {
      ...realRecord,
      id: 'QAR-FP-1',
      lotCode: 'LOTE-D1-011',
      area: 'press',
      areaLabel: QA_AREA_LABELS.press,
      machineId: 'press',
      outcome: 'subtle_defect',
      trueDefectPresent: false,
      misinterpreted: true,
      status: 'awaiting_supervisor',
      quarantinedCount: 2,
    };
    engine.management.qaInspections.push(falseRecord);
    engine.management.qaMetrics.quarantinedBoxes += 2;

    const fpEsc: QASupervisorEscalation = {
      id: 'QAE-FP-1',
      createdAtMin: 40,
      qaEmployeeId: qa.id,
      qaEmployeeName: qa.name,
      recordId: falseRecord.id,
      area: 'press',
      machineId: 'press',
      summary: 'Suspeita equivocada de microdesvio na Prensa P-01.',
      status: 'supervisor_checking',
      trustedWithoutCheck: false,
    };
    engine.management.qaEscalations.push(fpEsc);

    let pausedMachine: string | null = null;
    const fpOutcome = handleSupervisorQAEscalation(
      sup,
      fpEsc,
      {
        management: engine.management,
        machines: engine.machines,
        elapsedMin: 42,
        absNow: 42,
        emit: () => {},
        openMaintenanceCall: () => {},
        pauseMachineForVerification: (mId) => {
          pausedMachine = mId;
        },
        syncWorkerFromEmployee: () => {},
      },
      true
    );

    assert.equal(fpOutcome.falseAlarmDiscovered, true);
    assert.equal(fpOutcome.unnecessaryStop, true);
    assert.equal(pausedMachine, 'press');
    assert.equal(fpEsc.status, 'false_alarm_discovered');
    assert.equal(falseRecord.status, 'false_alarm_closed');
    assert.ok(engine.management.qaMetrics.unnecessaryStopsCount >= 1);
    assert.ok(falseRecord.followUpOutcome?.includes('não confirmou defeito'));
  });

  it('mantém histórico completo de inspeções sem expor porcentagens, fórmulas ou personalidade oculta', () => {
    const engine = new SimulationEngine();
    const qa = hireRole(engine, 'quality');
    qa.personality = 'meticulous';
    advanceGameMinutes(engine, 25);

    const snap = engine.getSnapshot();
    assert.ok(snap.management.qaInspections.length >= 1, 'deve existir histórico no snapshot');

    const forbiddenPatterns = [/%/, /multiplicador/i, /probabilidade/i, /confiabilidade/i, /personalidade/i];
    for (const label of [
      ...Object.values(QA_OUTCOME_LABELS),
      ...Object.values(QA_CAUSE_LABELS),
      ...Object.values(QA_AREA_LABELS),
    ]) {
      for (const rx of forbiddenPatterns) {
        assert.equal(rx.test(label), false, `rótulo de QA vazou informação oculta: "${label}"`);
      }
    }

    for (const rec of snap.management.qaInspections) {
      assert.ok(rec.dateLabel.length > 0);
      assert.ok(rec.productName.length > 0);
      assert.ok(rec.lotCode.length > 0);
      assert.ok(rec.areaLabel.length > 0);
      assert.ok(rec.problemSummary.length > 0);
      assert.ok(rec.actionTaken.length > 0);
      const userFacingText = [
        rec.problemSummary,
        rec.actionTaken,
        rec.followUpOutcome ?? '',
        ...rec.hypotheses.map((h) => h.evidenceNote),
      ].join(' ');
      for (const rx of forbiddenPatterns) {
        assert.equal(rx.test(userFacingText), false, `registro de inspeção vazou dado interno: "${userFacingText}"`);
      }
      if (rec.evidenceNotes) {
        for (const ev of rec.evidenceNotes) {
          for (const rx of forbiddenPatterns) {
            assert.equal(rx.test(ev), false, `evidência observável vazou dado interno: "${ev}"`);
          }
        }
      }
    }
  });

  it('gera evidências observáveis factuais no histórico sem expor causa oculta nem porcentagens', () => {
    const engine = new SimulationEngine();
    const qa = hireRole(engine, 'quality');
    qa.personality = 'meticulous';
    qa.experienceYears = 8;
    qa.competencies = {
      ...qa.competencies,
      quality: 94,
      analysis: 92,
      technical_knowledge: 90,
      organization: 88,
      communication: 86,
      leadership: 84,
    };

    const op = engine.management.employees.find((e) => e.assignedMachineId === 'press')!;
    const res = evaluateSampleInspection({
      qa,
      signals: {
        area: 'press',
        machineId: 'press',
        evidentDefect: true,
        subtleDefect: false,
        variation: false,
        defectCountEstimate: 3,
        machineIssueSignal: true,
        operationalIssueSignal: false,
        rawMaterialSignal: false,
        maintenanceRecent: true,
        commissioningPending: false,
        logisticsCongestion: false,
        trainingGap: false,
        priorNonConformingOnArea: 0,
      },
      operator: op,
      testimony: {
        statement: 'Começou logo depois da última manutenção na prensa.',
        quality: 'accurate',
      },
      calibratedLab: true,
      seed: 314,
      forceRoll: 0.05,
    });

    assert.equal(res.outcome, 'possible_machine_issue');
    assert.ok(res.evidenceNotes.some((n) => n.includes('Encontradas 3 peças com acabamento irregular')));
    assert.ok(res.evidenceNotes.some((n) => n.includes('Há indícios de problema na regulagem da prensa')));
    assert.ok(
      res.evidenceNotes.some((n) =>
        n.includes('O operador informou que o defeito começou após a última manutenção')
      )
    );
    for (const ev of res.evidenceNotes) {
      assert.equal(ev.includes('%'), false);
    }
  });

  it('executa a 7ª etapa ACOMPANHAR: pós-manutenção QA retorna fisicamente, re-amostra e valida se estabilizou ou persistiu', () => {
    const engine = new SimulationEngine();
    const qa = hireRole(engine, 'quality');
    qa.personality = 'meticulous';
    qa.experienceYears = 9;
    qa.competencies = {
      ...qa.competencies,
      quality: 96,
      analysis: 95,
      technical_knowledge: 94,
      organization: 92,
      communication: 90,
      leadership: 88,
    };

    const origRecord: QAInspectionRecord = {
      id: 'QAI-ORIG-01',
      timeMin: 15,
      dateLabel: 'Dia 1 · 08:15',
      inspectorId: qa.id,
      inspectorName: qa.name,
      area: 'press',
      areaLabel: QA_AREA_LABELS.press,
      machineId: 'press',
      productId: engine.management.currentProduct,
      productName: 'Componente Básico',
      lotCode: 'LOTE-D1-001',
      sampleSize: 6,
      outcome: 'possible_machine_issue',
      problemSummary: 'Encontradas 3 peças com acabamento irregular na Prensa P-01.',
      evidenceNotes: [
        'Encontradas 3 peças com acabamento irregular.',
        'Há indícios de problema na regulagem da prensa.',
      ],
      hypotheses: [{ kind: 'machine', evidenceNote: 'Há indícios de problema na regulagem da prensa.' }],
      decision: 'called_supervisor',
      actionTaken: 'Acionou supervisor e manutenção para Prensa P-01.',
      followUpOutcome: null,
      status: 'open',
      reworkCount: 0,
      scrapCount: 0,
      quarantinedCount: 2,
      trueDefectPresent: true,
      misinterpreted: false,
    };
    engine.management.qaInspections.push(origRecord);

    // Simula liberação de máquina após manutenção (dispara agendamento de ACOMPANHAR)
    const call = scheduleQAFollowUpAfterCorrection(engine.management, {
      area: 'press',
      machineId: 'press',
      sourceLabel: 'Manutenção (Roberto)',
      relatedRecordId: origRecord.id,
      absNow: 20,
    });
    assert.ok(call?.isFollowUp);
    assert.equal(call?.followUpForRecordId, origRecord.id);

    // Coloca a Prensa P-01 em condição estabilizada (sem defeito) e posiciona o QA no retorno
    engine.machines.press.wear = 8;
    engine.machines.press.spontaneousFault = null;
    engine.machines.press.commissioningChecklist.forEach((item) => {
      item.done = true;
    });
    engine.incident.stage = 0;
    qa.qaState = {
      phase: 'returning',
      stage: 'record',
      targetArea: 'press',
      targetLabel: QA_AREA_LABELS.press,
      targetX: 9.48,
      targetY: 7.75,
      phaseElapsedMin: 2,
      phaseDurationMin: 1,
      patrolIndex: 0,
      visibleAction: 'Retornando à área de qualidade',
      inspectionsCompletedToday: 1,
    };
    qa.worldX = 9.48;
    qa.worldY = 7.75;

    let sawFollowUpStage = false;
    for (let i = 0; i < 400; i += 1) {
      engine.step(0.4);
      if (qa.qaState?.stage === 'follow_up') sawFollowUpStage = true;
      if (engine.management.qaInspections.some((r) => r.followUpForRecordId === origRecord.id)) {
        break;
      }
    }

    assert.equal(sawFollowUpStage, true, 'QA deve entrar explicitamente na etapa follow_up (ACOMPANHAR)');
    const followUpRec = engine.management.qaInspections.find(
      (r) => r.followUpForRecordId === origRecord.id
    );
    assert.ok(followUpRec, 'QA deve registrar nova inspeção vinculada ao registro original');
    assert.ok(
      origRecord.followUpOutcome?.includes('QA re-verificou após correção'),
      `esperava followUpOutcome atualizado no registro original, obtido: ${origRecord.followUpOutcome}`
    );
  });

  it('não duplica descarte ao resolver pela gerência, fecha escalonamento pendente e recupera escalonamento órfão', () => {
    const engine = new SimulationEngine();
    const qa = hireRole(engine, 'quality');
    const sup = hireRole(engine, 'supervisor');

    engine.management.finishedGoods = 12;
    engine.management.logisticsZones.expeditionBoxes = 12;
    engine.management.logisticsZones.packagingOutputBoxes = 0;

    const record: QAInspectionRecord = {
      id: 'QAI-SCRAP-1',
      dateLabel: 'Dia 1 · 09:00',
      timeMin: 60,
      productId: 'basic_component',
      productName: 'Componente Básico',
      lotCode: 'LOTE-D1-SCRAP',
      sampleSize: 5,
      area: 'packaging',
      areaLabel: QA_AREA_LABELS.packaging,
      machineId: 'packaging',
      inspectorId: qa.id,
      inspectorName: qa.name,
      involvedEmployeeId: null,
      involvedEmployeeName: null,
      operatorStatement: null,
      outcome: 'evident_defect',
      problemSummary: 'Encontradas 3 peças com selagem irregular.',
      evidenceNotes: ['Encontradas 3 caixas com selagem irregular.'],
      hypotheses: [{ kind: 'machine', evidenceNote: 'Sinais de variação na embalagem.' }],
      decision: 'called_supervisor',
      actionTaken: 'Acionou supervisor.',
      followUpOutcome: null,
      status: 'awaiting_supervisor',
      reworkCount: 0,
      scrapCount: 0,
      quarantinedCount: 0,
      trueDefectPresent: true,
      misinterpreted: false,
      escalatedToSupervisorId: sup.id,
    };
    const esc: QASupervisorEscalation = {
      id: 'QAE-SCRAP-1',
      recordId: record.id,
      qaEmployeeId: qa.id,
      qaEmployeeName: qa.name,
      area: 'packaging',
      machineId: 'packaging',
      createdAtMin: 60,
      status: 'supervisor_checking',
      summary: record.problemSummary,
    };
    engine.management.qaInspections.push(record);
    engine.management.qaEscalations.push(esc);
    qa.qaState = {
      phase: 'waiting',
      stage: 'record',
      targetArea: 'packaging',
      targetLabel: QA_AREA_LABELS.packaging,
      targetX: 7.75,
      targetY: 8.15,
      phaseElapsedMin: 0,
      phaseDurationMin: 5,
      patrolIndex: 0,
      visibleAction: 'Aguardando verificação do supervisor',
      waitingForEscalationId: esc.id,
      inspectionsCompletedToday: 1,
    };

    // 1) Se supervisor troca de cargo sem concluir, escalonamento órfão volta para 'pending'
    sup.supervisorState = {
      phase: 'moving',
      targetKind: 'quality_escalation',
      targetId: esc.id,
      targetLabel: 'QA · Embalagem E-03',
      targetX: 7.75,
      targetY: 8.15,
      phaseElapsedMin: 0,
      phaseDurationMin: 2,
      patrolIndex: 0,
      visibleAction: 'Indo conferir QA',
      lastObservationAtMin: 0,
    };
    assert.equal(engine.changeEmployeeRole(sup.id, 'operator'), true);
    assert.equal(esc.status, 'pending', 'escalonamento deve voltar para pending se supervisor mudar de cargo');

    // 2) Gerência descarta diretamente: scrappedByQA deve somar exatamente 2 (nunca 4) e liberar QA + fechar escalonamento
    const scrappedBefore = engine.management.qaMetrics.scrappedByQA;
    const resolved = resolveQAInspectionByPlayer(engine.management, record.id, 'scrap', {
      elapsedMin: 62,
      absNow: 62,
      chargeQualityCost: () => {},
      emit: () => {},
    });
    assert.equal(resolved, true);
    assert.equal(
      engine.management.qaMetrics.scrappedByQA - scrappedBefore,
      2,
      'scrappedByQA não pode ser contabilizado em dobro quando retirado do estoque'
    );
    assert.equal(esc.status, 'confirmed_action', 'escalonamento vinculado deve ser encerrado quando gerência resolve');
    assert.equal(qa.qaState.waitingForEscalationId, null, 'QA em espera deve ser liberado após decisão da gerência');
  });
});

