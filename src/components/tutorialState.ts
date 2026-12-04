import { CanvasHighlightTarget } from '../canvas/factoryRenderer';
import { SimulationSnapshot } from '../engine/types';

export type TutorialStepId =
  | 'budget_and_goal'
  | 'initial_install'
  | 'production_line'
  | 'employees_intro'
  | 'investigate_action'
  | 'basic_maintenance'
  | 'first_sale_delivery'
  | 'admin_unlocks'
  | 'completed';

export interface TutorialSignals {
  inspectedEmployee: boolean;
  completedInvestigation: boolean;
  triggeredMaintenance: boolean;
}

export interface TutorialState {
  step: TutorialStepId;
  dismissed: boolean;
  signals: TutorialSignals;
}

export interface TutorialStepContent {
  id: Exclude<TutorialStepId, 'completed'>;
  stepNumber: number;
  totalSteps: number;
  title: string;
  guidance: string;
  targetLabel: string;
  target: CanvasHighlightTarget;
  actionButtonLabel: string;
}

export const TUTORIAL_STEP_ORDER: Exclude<TutorialStepId, 'completed'>[] = [
  'budget_and_goal',
  'initial_install',
  'production_line',
  'employees_intro',
  'investigate_action',
  'basic_maintenance',
  'first_sale_delivery',
  'admin_unlocks',
];

const STEP_CONTENT: Record<
  Exclude<TutorialStepId, 'completed'>,
  Omit<TutorialStepContent, 'stepNumber' | 'totalSteps'>
> = {
  budget_and_goal: {
    id: 'budget_and_goal',
    title: 'Orçamento e 1º pedido',
    guidance:
      'Capital inicial de R$ 18.000. Meta: 40 un. do Pedido #104 até 12:30.',
    targetLabel: 'Topo · Pedido e Caixa',
    target: 'hud_budget_order',
    actionButtonLabel: 'Continuar',
  },
  initial_install: {
    id: 'initial_install',
    title: 'Instalação da linha',
    guidance:
      'P-01, M-02 e E-03 estão sendo instaladas agora para iniciar a produção.',
    targetLabel: '3 máquinas da linha',
    target: 'all_machines',
    actionButtonLabel: 'Continuar',
  },
  production_line: {
    id: 'production_line',
    title: 'Funcionamento da linha',
    guidance:
      'Prensa P-01 estampa, M-02 monta e E-03 embala para completar o pedido.',
    targetLabel: 'Prensa P-01',
    target: 'press',
    actionButtonLabel: 'Continuar',
  },
  employees_intro: {
    id: 'employees_intro',
    title: 'Operadores do turno',
    guidance:
      'Marcos (P-01), Clara (M-02) e Tiago (E-03) operam a linha. Toque em um deles.',
    targetLabel: 'Equipe na linha',
    target: 'employees',
    actionButtonLabel: 'Continuar',
  },
  investigate_action: {
    id: 'investigate_action',
    title: 'Observar e Conversar',
    guidance:
      'Toque em uma máquina e use Observar ou Conversar para ler o diagnóstico.',
    targetLabel: 'Prensa P-01',
    target: 'press',
    actionButtonLabel: 'Continuar',
  },
  basic_maintenance: {
    id: 'basic_maintenance',
    title: 'Manutenção desde o Turno 1',
    guidance:
      'Manutenção básica já está liberada na ficha da máquina (pausa a estação).',
    targetLabel: 'Prensa P-01',
    target: 'press',
    actionButtonLabel: 'Continuar',
  },
  first_sale_delivery: {
    id: 'first_sale_delivery',
    title: 'Produção e 1ª venda',
    guidance:
      'Ao completar 40 caixas aprovadas, o Pedido #104 fecha e soma a 1ª venda.',
    targetLabel: 'Expedição',
    target: 'dock',
    actionButtonLabel: 'Continuar',
  },
  admin_unlocks: {
    id: 'admin_unlocks',
    title: 'Sistemas futuros',
    guidance:
      'Doca, Contratos, Obras, Diretrizes e P&D serão liberados conforme a fábrica evolui.',
    targetLabel: 'Fábrica',
    target: null,
    actionButtonLabel: 'Concluir',
  },
};

export function createInitialTutorialState(options?: {
  isAuditorMode?: boolean;
}): TutorialState {
  return {
    step: options?.isAuditorMode ? 'completed' : 'budget_and_goal',
    dismissed: Boolean(options?.isAuditorMode),
    signals: {
      inspectedEmployee: false,
      completedInvestigation: false,
      triggeredMaintenance: false,
    },
  };
}

export function getActiveTutorialContent(
  state: TutorialState
): TutorialStepContent | null {
  if (state.dismissed || state.step === 'completed') return null;
  const idx = TUTORIAL_STEP_ORDER.indexOf(state.step);
  if (idx < 0) return null;
  const base = STEP_CONTENT[state.step];
  return {
    ...base,
    stepNumber: idx + 1,
    totalSteps: TUTORIAL_STEP_ORDER.length,
  };
}

export function advanceTutorialStep(state: TutorialState): TutorialState {
  if (state.step === 'completed') return state;
  const idx = TUTORIAL_STEP_ORDER.indexOf(state.step);
  if (idx < 0 || idx >= TUTORIAL_STEP_ORDER.length - 1) {
    return { ...state, step: 'completed' };
  }
  return {
    ...state,
    step: TUTORIAL_STEP_ORDER[idx + 1],
  };
}

export function dismissTutorial(state: TutorialState): TutorialState {
  return {
    ...state,
    dismissed: true,
    step: 'completed',
  };
}

export function recordTutorialSignal(
  state: TutorialState,
  signal: keyof TutorialSignals
): TutorialState {
  if (state.signals[signal]) return state;
  return {
    ...state,
    signals: {
      ...state.signals,
      [signal]: true,
    },
  };
}

export function syncTutorialWithSnapshot(
  state: TutorialState,
  snapshot: SimulationSnapshot
): TutorialState {
  if (state.dismissed || state.step === 'completed') return state;

  const allInstalled =
    snapshot.machines.press.installRemainingMin <= 0 &&
    snapshot.machines.assembly.installRemainingMin <= 0 &&
    snapshot.machines.packaging.installRemainingMin <= 0;
  const hasInvestigated =
    state.signals.completedInvestigation ||
    Object.values(snapshot.findings).some(
      (byTool) => Boolean(byTool?.observe) || Boolean(byTool?.talk)
    );
  const hasMaintained =
    state.signals.triggeredMaintenance ||
    Object.values(snapshot.machines).some(
      (m) => m.pendingIntervention === 'maintenance' || m.status === 'MAINTENANCE'
    );
  const firstOrderDone = snapshot.orders.some((o) => o.completedAtMin !== null);

  if (state.step === 'initial_install' && allInstalled) {
    return { ...state, step: 'production_line' };
  }
  if (state.step === 'employees_intro' && state.signals.inspectedEmployee) {
    return { ...state, step: 'investigate_action' };
  }
  if (state.step === 'investigate_action' && hasInvestigated) {
    return { ...state, step: 'basic_maintenance' };
  }
  if (state.step === 'basic_maintenance' && hasMaintained) {
    return { ...state, step: 'first_sale_delivery' };
  }
  if (state.step === 'first_sale_delivery' && firstOrderDone) {
    return { ...state, step: 'admin_unlocks' };
  }

  return state;
}
