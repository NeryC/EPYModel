import { describe, it, expect, beforeAll, vi } from 'vitest';
import { render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { axe } from 'jest-axe';
import graphInfoReducer, { setSimulation } from '../../../store/reducers/graphInfoSlice';
// Note: `components/SimulationGraph/index.tsx` does `export *`, which does
// not re-export default exports, so we import the component file directly.
import SimulationGraph from '../SimulationGraph';
import spanish from '../../../public/locales/es/common.json';
import english from '../../../public/locales/en/common.json';

const series = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ fecha: `day-${i}`, value: i }));

function makeStore(withDemand = false) {
  const store = configureStore({ reducer: graphInfoReducer });
  store.dispatch(
    setSimulation({
      cumulative: series(30),
      cumulative_deaths: series(30),
      exposed: series(30),
      hospitalized: series(30).map((point, day) => ({ ...point, day, value: 50 })),
      immune: series(30),
      infectious: series(30),
      susceptible: series(30),
      uci: series(30).map((point, day) => ({
        ...point, day, value: 10, demand: withDemand ? 14 : undefined,
      })),
    }),
  );
  return store;
}

describe('SimulationGraph (smoke)', () => {
  it('ships the ward breakdown and transition timing in both languages', () => {
    for (const translations of [spanish, english]) {
      expect(translations['rt-list-description']).toContain('23');
      expect(translations['ward-waiting']).toBeTruthy();
    }
  });
  beforeAll(() => {
    Element.prototype.getBoundingClientRect = vi.fn(() => ({
      width: 800,
      height: 400,
      top: 0,
      left: 0,
      right: 800,
      bottom: 400,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })) as never;
  });

  it('mounts without crashing for type=cumulative', () => {
    const store = makeStore();
    const { container } = render(
      <Provider store={store}>
        <SimulationGraph type="cumulative" />
      </Provider>,
    );
    expect(container.firstChild).toBeInTheDocument();
  });

  it('separates the ward total only when matched ICU demand is available', () => {
    for (const withDemand of [true, false]) {
      const view = render(<Provider store={makeStore(withDemand)}><SimulationGraph type="hospitalized" /></Provider>);
      const cells = view.container.querySelectorAll('tbody tr:first-child td');
      expect(Array.from(cells, cell => cell.textContent)).toEqual(withDemand ? ['0', '50', '46', '4'] : ['0', '50']);
      view.unmount();
    }
  });

  it('passes basic accessibility checks', async () => {
    const store = makeStore();
    const { container } = render(
      <Provider store={store}>
        <SimulationGraph type="cumulative" />
      </Provider>,
    );
    const results = await axe(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});
