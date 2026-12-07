/// <reference types="cypress" />

/**
 * Demostración grabada del POS: tres ventas reales (efectivo, débito y transferencia) y el
 * stock que queda después. A diferencia de las pruebas de `cypress/e2e`, no simula la API:
 * registra las ventas en la base del sistema que se esté usando. Por eso no corre en el
 * pipeline; se graba a mano contra el POS de Docker:
 *
 *   npx cypress run --config '{"e2e":{"specPattern":"cypress/demo/**\/*.cy.ts","video":true}}'
 *
 * Usa prendas con unidades en la sala de ventas, para que ninguna venta pida retirar de bodega.
 */

export {};

const VENTAS = [
  { sku: 'RS-0002', medio: 'EFECTIVO', titulo: 'Venta 1 de 3 · Efectivo' },
  { sku: 'RS-0008', medio: 'TARJETA', titulo: 'Venta 2 de 3 · Tarjeta de débito' },
  { sku: 'RS-0003', medio: 'TRANSFERENCIA', titulo: 'Venta 3 de 3 · Transferencia' },
] as const;

const PAUSA = 900;

/** Rótulo fijo sobre la pantalla del POS, para que el video se entienda sin sonido. */
function rotulo(texto: string, detalle = '') {
  cy.document().then((doc) => {
    let caja = doc.getElementById('demo-rotulo');
    if (!caja) {
      caja = doc.createElement('div');
      caja.id = 'demo-rotulo';
      caja.setAttribute(
        'style',
        'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:100000;background:#dc2626;color:#fff;' +
          'font:700 26px system-ui,sans-serif;padding:14px 28px;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.5);' +
          'text-align:center;white-space:pre-line;pointer-events:none;max-width:90vw',
      );
      doc.body.append(caja);
    }
    caja.textContent = detalle ? `${texto}\n${detalle}` : texto;
  });
}

/**
 * Busca cada prenda en la barra del POS, sin agregarla, y lee lo disponible que muestra la
 * lista ("Disp: 7"). Cada una queda un momento en pantalla, para que se vea en el video.
 */
function disponibles(): Cypress.Chainable<Record<string, number>> {
  const leidos: Record<string, number> = {};
  for (const { sku } of VENTAS) {
    cy.get('.scan-input').clear().type(sku);
    cy.contains('.buscador-opcion', `SKU ${sku}`)
      .find('.buscador-datos span')
      .first()
      .invoke('text')
      .then((texto) => {
        leidos[sku] = Number(texto.replace(/\D/g, ''));
      });
    cy.wait(PAUSA);
  }
  cy.get('.scan-input').clear();
  return cy.wrap(leidos);
}

describe('POS · tres ventas y el stock actualizado', () => {
  it('vende tres prendas y el catálogo muestra una unidad menos de cada una', () => {
    // Sin máquina de cobro: la tarjeta se pasa por un terminal aparte y el POS registra el medio.
    cy.visit('/login', { onBeforeLoad: (win) => win.localStorage.setItem('pos_maquina_cobro', JSON.stringify({ activa: false })) });
    rotulo('POS Rockstar · inicio de sesión del vendedor');
    cy.get('#login-email input').clear().type('vendedor@rockstar.cl', { delay: 20 });
    cy.get('#login-password input').clear().type('vendedor123', { delay: 20 });
    cy.get('ion-button[type="submit"]').click();
    cy.get('.scan-input', { timeout: 20000 }).should('be.visible');

    rotulo('Stock antes de vender', VENTAS.map((v) => v.sku).join(' · '));
    disponibles().then((antes) => {
      for (const venta of VENTAS) {
        rotulo(venta.titulo, venta.sku);
        cy.get('.scan-input').clear().type(`${venta.sku}{enter}`);
        cy.get('ion-button.cobrar-button').click();
        cy.get('[data-medio="EFECTIVO"]').should('be.visible');
        if (venta.medio === 'EFECTIVO') {
          cy.get('.montos-rapidos button').last().click();
        } else if (venta.medio === 'TARJETA') {
          cy.get('[data-medio="TARJETA"]').click();
          cy.get('ion-radio[value="DEBITO_PRESENCIAL"]').click();
        } else {
          cy.get('[data-medio="TRANSFERENCIA"]').click();
          cy.get('.detalle-pago input[type="text"]').type('OP12345');
        }
        cy.wait(PAUSA / 2);
        cy.get('ion-button.confirmar-cobro').click();
        cy.contains('Boleta de Venta', { timeout: 20000 }).should('be.visible');
        cy.wait(PAUSA * 1.5);
        cy.get('ion-button.boleta-cerrar-btn').click();
        cy.get('.carrito-vacio').should('be.visible');
      }

      // El POS recarga el catálogo tras cada venta: cada prenda debe tener una unidad menos.
      rotulo('Stock actualizado', VENTAS.map(({ sku }) => `${sku}: ${antes[sku]} → ${antes[sku]! - 1}`).join('\n'));
      disponibles().then((despues) => {
        for (const { sku } of VENTAS) {
          expect(despues[sku], `disponible de ${sku}`).to.equal(antes[sku]! - 1);
        }
      });
      cy.wait(PAUSA * 2);
    });
  });
});
