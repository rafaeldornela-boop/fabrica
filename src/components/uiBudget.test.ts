import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  condenseProposalCard,
  countWords,
  getContractOfferCards,
  getExpansionPreviewCard,
  getLabResearchCards,
} from './playerCardFormatters';
import { createInitialManagementState } from '../engine/factoryManagement';
import { ManagerProposal, ManagerProposalAction } from '../engine/types';

const AUDITOR_AND_TEST_EXCLUDES = new Set([
  'AuditorContextualSheet.tsx',
  'AuditorShiftReport.tsx',
  'ManagementPanel.tsx',
]);

function discoverPlayerComponentFiles(): string[] {
  const dir = path.resolve(process.cwd(), 'src/components');
  const entries = fs.readdirSync(dir);
  const componentFiles = entries
    .filter(
      (name) =>
        (name.endsWith('.tsx') || name.endsWith('.ts')) &&
        !name.endsWith('.test.ts') &&
        !AUDITOR_AND_TEST_EXCLUDES.has(name)
    )
    .map((name) => `src/components/${name}`)
    .sort();
  return ['src/App.tsx', ...componentFiles];
}

const PLAYER_UI_FILES = discoverPlayerComponentFiles();
const NO_TAB_NO_SCROLL_FILES = PLAYER_UI_FILES.filter(
  (file) => file.endsWith('.tsx') && file !== 'src/App.tsx'
);

function readWorkspaceFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('Orçamento de texto e disciplina visual do jogador', () => {
  it('inclui todos os arquivos de componentes do jogador (sem exclusões acidentais)', () => {
    assert.ok(PLAYER_UI_FILES.includes('src/components/SectorQuickNav.tsx'));
    assert.ok(PLAYER_UI_FILES.includes('src/components/progressionFlags.ts'));
    assert.equal(
      fs.existsSync(path.resolve(process.cwd(), 'src/components/InvestigationDrawer.tsx')),
      false,
      'InvestigationDrawer morto deve permanecer removido'
    );
  });

  it('nenhum componente do jogador usa text-[9px], text-[10px] ou text-[11px]', () => {
    for (const file of PLAYER_UI_FILES) {
      const content = readWorkspaceFile(file);
      assert.equal(
        /text-\[(?:9|10|11)px\]/.test(content),
        false,
        `${file} contém fonte menor que 12px`
      );
    }
  });

  it('componentes do jogador não têm abas, rolagem nem botão Pressionar', () => {
    for (const file of NO_TAB_NO_SCROLL_FILES) {
      const content = readWorkspaceFile(file);
      assert.equal(
        /role="tablist"/.test(content),
        false,
        `${file} não deve conter abas (role="tablist")`
      );
      assert.equal(
        /overflow-y-auto/.test(content),
        false,
        `${file} não deve conter rolagem (overflow-y-auto)`
      );
      assert.equal(
        /\bPressionar\b/.test(content),
        false,
        `${file} não deve exibir botão Pressionar`
      );
    }
  });

  it('ContextualSheet permanece enxuto (< 1000 linhas)', () => {
    const content = readWorkspaceFile('src/components/ContextualSheet.tsx');
    const lines = content.split('\n').length;
    assert.ok(lines < 1000, `ContextualSheet tem ${lines} linhas (meta < 1000)`);
  });

  it('todos os cartões de decisão respeitam o limite de <= 12 palavras visíveis', () => {
    const samples: ManagerProposalAction[] = [
      { kind: 'machine_upgrade', machineId: 'press', modelId: 'press_servo' },
      { kind: 'aux_machine', auxType: 'aux_cnc_cell' },
      { kind: 'build_facility', facilityType: 'rd_lab' },
      { kind: 'expand_factory', targetLevel: 1 },
      { kind: 'large_contract', offerId: 'OF-1' },
      { kind: 'product_research', projectId: 'prod_automotive_module' },
      { kind: 'tech_research', techId: 'tech_robotic_finishing' },
      { kind: 'financing', principal: 10000, totalRepayment: 11800, dailyInstallment: 1967, days: 6 },
      { kind: 'replace_manager', employeeId: 'EMP-1', role: 'manager' },
      { kind: 'hire_key_role', role: 'mechanic', shift: 1 },
      { kind: 'special_tool', toolId: 'vibration_analyzer', ticketId: 'TK-1' },
    ];

    for (const action of samples) {
      const fakeProposal: ManagerProposal = {
        id: 'PROP-1',
        key: action.kind,
        kind: action.kind,
        title: 'Proposta estratégica longa da gerência para aprovação imediata da diretoria',
        proposerName: 'Carlos',
        proposerRole: 'Gerente',
        createdAtMin: 10,
        status: 'pending',
        what: 'Texto longo interno',
        why: 'Motivo longo interno',
        cost: 5000,
        financialImpact: 'Impacto',
        benefits: 'Benefícios',
        risks: 'Riscos',
        ifRefused: 'Recusa',
        action,
      };
      const card = condenseProposalCard(fakeProposal);
      const words = countWords(card.headline);
      assert.ok(words > 0 && words <= 12, `${action.kind}: "${card.headline}" tem ${words} palavras`);
    }

    const mgmt = createInitialManagementState();
    const labCards = getLabResearchCards(mgmt);
    assert.ok(labCards.length <= 3, 'Pesquisa deve exibir no máximo 3 opções');
    for (const c of labCards) {
      assert.ok(countWords(c.title) <= 12, `Pesquisa "${c.title}" excede 12 palavras`);
    }

    const contractCards = getContractOfferCards(mgmt);
    assert.ok(contractCards.length <= 3, 'Contratos devem exibir no máximo 3 opções');
    for (const c of contractCards) {
      assert.ok(countWords(c.headline) <= 12, `Contrato "${c.headline}" excede 12 palavras`);
    }

    const expansion = getExpansionPreviewCard(mgmt);
    assert.ok(expansion.facilities.length <= 3, 'Obras devem exibir no máximo 3 opções');
  });
});
