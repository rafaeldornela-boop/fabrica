import assert from 'node:assert/strict';
import test from 'node:test';
import { hitTestPickTargets, PickTargetLike } from './picking';

interface PortalPick extends PickTargetLike {
  portalId?: string;
}

test('hitTestPickTargets selects portal door target on mobile touch viewport (390x844)', () => {
  const targets: PortalPick[] = [
    {
      kind: 'facility',
      portalId: 'bg_hall',
      bounds: { minX: 60, minY: 180, maxX: 280, maxY: 420 },
    },
    {
      kind: 'portal',
      portalId: 'portal_warehouse',
      bounds: { minX: 112, minY: 230, maxX: 146, maxY: 274 },
    },
  ];

  // Toque em dispositivo móvel próximo à porta do almoxarifado dentro de 76x76 hitbox expandida
  const hit = hitTestPickTargets(targets, 130, 250, { isTouchViewport: true });
  assert.ok(hit);
  assert.equal(hit.kind, 'portal');
  assert.equal(hit.portalId, 'portal_warehouse');
});
