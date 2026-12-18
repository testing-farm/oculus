const requestIdMock = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const nowMs = Date.parse('2026-12-11T12:00:00Z');

function visitWithRequest (url, fixtureName, overrides = {}) {
    cy.fixture(fixtureName).then((base) => {
        cy.intercept(
            'GET',
            `https://api.testing-farm.io/v0.1/requests/${requestIdMock}`,
            { ...base, ...overrides }
        );
        cy.clock(nowMs, ['Date']);
        cy.visit(`${url}&requestId=${requestIdMock}`);
    });
}

describe('artifacts retention banner', () => {
    it('shows active expiration outside #main and persists across re-renders', () => {
        visitWithRequest('/results.html?url=scenarios/tmt-mixed', 'complete.json', {
            artifacts_expire_at: '2027-03-11T12:00:00.123456',
            artifacts_removed_at: null,
            settings: { artifacts: { retention: '90d' } }
        });

        cy.get('#overall-result').should('have.text', 'failed');
        cy.get('#main #artifacts-retention').should('not.exist');
        cy.get('body > #artifacts-retention')
            .should('be.visible')
            .and('have.class', 'retention-bar')
            .and('not.have.class', 'retention-expiring')
            .and('not.have.class', 'retention-expired')
            .and('not.have.class', 'retention-removed')
            .and('have.text', 'Artifacts expire: 2027-03-11 UTC (in 90 days) · Retention: 90d')
            .and('have.attr', 'title', 'Expiration date: 2027-03-11 12:00 UTC');

        cy.get('#show_passed').click({ force: true });
        cy.get('main > details:first-of-type summary').should('have.class', 'result-pass');

        cy.get('#test-search').type('DISTGIT');
        cy.get('main > details.plan').should('have.length', 1);

        cy.get('body > #artifacts-retention')
            .should('be.visible')
            .and('have.text', 'Artifacts expire: 2027-03-11 UTC (in 90 days) · Retention: 90d');
    });

    it('renders remaining visible retention states', () => {
        const cases = [
            {
                expire: '2026-12-11T12:30:00',
                cls: 'retention-expiring',
                text: 'Artifacts expire: 2026-12-11 UTC (in <1 hour)'
            },
            {
                expire: '2026-12-11T17:00:00',
                cls: 'retention-expiring',
                text: 'Artifacts expire: 2026-12-11 UTC (in 5 hours)'
            },
            {
                expire: '2026-12-12T12:00:00',
                retention: '1d',
                cls: 'retention-expiring',
                text: 'Artifacts expire: 2026-12-12 UTC (in 1 day) · Retention: 1d'
            },
            {
                expire: '2026-12-10T12:00:00',
                retention: '7d',
                cls: 'retention-expired',
                text: 'Artifacts expired: 2026-12-10 UTC (pending removal) · Retention: 7d'
            },
            {
                expire: '2026-12-10T12:00:00',
                removed: '2026-12-11T03:05:00',
                retention: '7d',
                cls: 'retention-removed',
                text: 'Artifacts removed: 2026-12-11 UTC · Retention: 7d',
                title: 'Removed at 2026-12-11 03:05 UTC (expired at 2026-12-10 12:00 UTC)'
            },
            {
                url: '/results.html?url=scenarios/tf-synthetic-error',
                fixture: 'error.json',
                overall: 'error',
                expire: '2027-01-10T12:00:00',
                retention: '30d',
                text: 'Artifacts expire: 2027-01-10 UTC (in 30 days) · Retention: 30d'
            },
            {
                url: '/results.html?url=scenarios/tf-synthetic-error',
                fixture: 'canceled.json',
                overall: 'canceled',
                expire: '2027-01-10T12:00:00',
                retention: '30d',
                text: 'Artifacts expire: 2027-01-10 UTC (in 30 days) · Retention: 30d'
            }
        ];

        for (const c of cases) {
            visitWithRequest(c.url || '/results.html?url=scenarios/tmt-single-pass', c.fixture || 'complete.json', {
                artifacts_expire_at: c.expire,
                artifacts_removed_at: c.removed ?? null,
                settings: c.retention ? { artifacts: { retention: c.retention } } : null
            });
            if (c.overall) { cy.get('#overall-result').should('have.text', c.overall) }
            cy.get('#artifacts-retention')
                .should('be.visible')
                .and('have.class', c.cls || 'retention-bar')
                .and('have.text', c.text);
            if (!c.cls) {
                cy.get('#artifacts-retention')
                    .should('not.have.class', 'retention-expiring')
                    .and('not.have.class', 'retention-expired')
                    .and('not.have.class', 'retention-removed');
            }
            if (c.title) {
                cy.get('#artifacts-retention').should('have.attr', 'title', c.title);
            }
        }
    });

    it('hides banner when timestamps are absent, running, or malformed', () => {
        const cases = [
            ['/results.html?url=scenarios/tmt-single-pass', 'complete.json', 'passed', null],
            ['/results.html?url=scenarios/tmt-inprogress-pending', 'running.json', 'in progress', null],
            ['/results.html?url=scenarios/tmt-single-pass', 'complete.json', 'passed', 'not-a-date']
        ];

        for (const [url, fixture, overall, expire] of cases) {
            visitWithRequest(url, fixture, { artifacts_expire_at: expire, artifacts_removed_at: null });
            cy.get('#overall-result').should('have.text', overall);
            cy.get('#artifacts-retention').should('not.be.visible').and('have.attr', 'hidden');
        }
    });
});
