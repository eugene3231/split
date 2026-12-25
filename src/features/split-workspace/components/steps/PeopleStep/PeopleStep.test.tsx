import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useReceiptStore } from '@features/split-workspace/stores/receiptStore';
import { useSavedGroupsStore } from '@features/split-workspace/stores/savedGroupsStore';
import { makeItem, makeReceipt } from '../../../../../tests/integration/testHelpers';
import { loadSavedGroups } from '@features/split-workspace/logic/savedGroups';
import { PeopleStep } from './PeopleStep';
import { NOBODY, equalShares, makeAssignment } from '@features/split-workspace/logic/assignment';

function peopleNames() {
  return useReceiptStore.getState().people.map((person) => person.name);
}

function addNames(names: string) {
  fireEvent.change(screen.getByTestId('people-input'), { target: { value: names } });
  fireEvent.click(screen.getByTestId('people-add-btn'));
}

beforeEach(() => {
  window.localStorage.clear();
  useReceiptStore.getState().resetSplit();
  useSavedGroupsStore.setState({ groups: [] });
});

describe('PeopleStep name field', () => {
  it('adds every typed name and empties the field', () => {
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);

    addNames(' Ana, Ben ,, Cai');

    expect(peopleNames()).toEqual(['Ana', 'Ben', 'Cai']);
    expect(screen.getByTestId('people-input')).toHaveValue('');
  });

  it('empties the field when every typed name is already in the split', () => {
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);
    addNames('Ana');

    addNames('ana');

    expect(peopleNames()).toEqual(['Ana']);
    expect(screen.getByTestId('people-input')).toHaveValue('');
  });

  it('keeps what was typed when it holds no name', () => {
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);

    addNames(' , ');

    expect(peopleNames()).toEqual([]);
    expect(screen.getByTestId('people-input')).toHaveValue(' , ');
  });
});

describe('PeopleStep list', () => {
  it('starts with only the name field, and lists people once there are some', () => {
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);
    expect(screen.queryByTestId('people-list')).not.toBeInTheDocument();

    addNames('Ana, Ben');

    expect(screen.getByRole('heading', { name: 'People in this split 2' })).toBeInTheDocument();
    expect(screen.getByTestId('people-input')).toHaveFocus();
  });

  it('removes someone only by the button beside their name', () => {
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);
    addNames('Ana, Ben');

    fireEvent.click(screen.getByText('Ana'));
    expect(peopleNames()).toEqual(['Ana', 'Ben']);

    fireEvent.click(screen.getByRole('button', { name: 'Remove Ana' }));
    expect(peopleNames()).toEqual(['Ben']);
  });
});

describe('PeopleStep sample split', () => {
  it('loads Lunch for 3 from a blank split', () => {
    const onLoadWorkspace = vi.fn();
    render(<PeopleStep onLoadWorkspace={onLoadWorkspace} />);

    fireEvent.click(screen.getByRole('button', { name: 'Try the Lunch for 3 sample' }));

    expect(onLoadWorkspace.mock.calls[0][0].people).toHaveLength(3);
  });

  it('is not offered once someone is added', () => {
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);

    addNames('Ana');

    expect(screen.queryByTestId('try-sample-btn')).not.toBeInTheDocument();
  });

  it('is not offered over a receipt with items on it, even with nobody in the split', () => {
    useReceiptStore.setState({
      receipts: [makeReceipt({ id: 'r1', items: [makeItem({ name: 'Laksa' })] })],
      activeReceiptId: 'r1',
    });
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);

    expect(screen.queryByTestId('try-sample-btn')).not.toBeInTheDocument();
  });

  it('is not offered to someone with saved groups', () => {
    useSavedGroupsStore.setState({ groups: [{ id: 'g1', name: 'Housemates', names: ['Ana'] }] });
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);

    expect(screen.queryByTestId('try-sample-btn')).not.toBeInTheDocument();
  });
});

describe('PeopleStep saved groups', () => {
  it('saves the current people as a named group that survives a reload', () => {
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);
    addNames('Ana, Ben, Cai');

    fireEvent.click(screen.getByTestId('save-group-btn'));
    fireEvent.change(screen.getByTestId('save-group-name-input'), {
      target: { value: 'Housemates' },
    });
    fireEvent.click(screen.getByTestId('save-group-submit'));

    expect(screen.getByTestId('saved-groups')).toHaveTextContent('Housemates');
    expect(loadSavedGroups()).toEqual([
      expect.objectContaining({ name: 'Housemates', names: ['Ana', 'Ben', 'Cai'] }),
    ]);
  });

  it('offers to save a group only once two people are added', () => {
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);
    addNames('Ana');

    expect(screen.queryByTestId('save-group-btn')).not.toBeInTheDocument();
  });

  it('adds everyone in a saved group in one tap, skipping people already in the split', () => {
    useSavedGroupsStore.setState({
      groups: [{ id: 'g1', name: 'Housemates', names: ['Ana', 'Ben', 'Cai'] }],
    });
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);
    addNames('ben, Zoe');

    fireEvent.click(screen.getByTestId('saved-group-g1'));

    expect(peopleNames()).toEqual(['ben', 'Zoe', 'Ana', 'Cai']);
    expect(screen.getByTestId('saved-group-g1')).toBeDisabled();
  });

  it('keeps a half-typed name in the input when a group is added', () => {
    useSavedGroupsStore.setState({
      groups: [{ id: 'g1', name: 'Housemates', names: ['Ana', 'Ben'] }],
    });
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);
    fireEvent.change(screen.getByTestId('people-input'), { target: { value: 'Dee' } });

    fireEvent.click(screen.getByTestId('saved-group-g1'));

    expect(screen.getByTestId('people-input')).toHaveValue('Dee');
  });

  it('deletes a saved group only from Manage groups without removing current people', () => {
    useSavedGroupsStore.setState({
      groups: [{ id: 'g1', name: 'Housemates', names: ['Ana', 'Ben'] }],
    });
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);

    addNames('Ana, Ben');
    expect(
      screen.queryByRole('button', { name: 'Delete Housemates group' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Manage groups' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Housemates group' }));

    expect(loadSavedGroups()).toEqual([]);
    expect(peopleNames()).toEqual(['Ana', 'Ben']);
    expect(screen.getByText('No saved groups')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByTestId('saved-groups')).not.toBeInTheDocument();
  });
  it('shows members before a group is added and keeps adding separate from managing', () => {
    useSavedGroupsStore.setState({
      groups: [{ id: 'g1', name: 'Housemates', names: ['Ana', 'Ben', 'Cai'] }],
    });
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);

    expect(screen.getByTestId('saved-group-g1')).toHaveTextContent('Ana, Ben, Cai');
    fireEvent.click(screen.getByRole('button', { name: 'Manage groups' }));
    expect(screen.queryByTestId('saved-group-g1')).not.toBeInTheDocument();
    expect(screen.getByText('Ana, Ben, Cai')).toBeVisible();
    expect(peopleNames()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByTestId('saved-group-g1'));
    expect(peopleNames()).toEqual(['Ana', 'Ben', 'Cai']);
  });

  it('removes all current people and assignments across receipts while keeping groups and typed input', () => {
    useSavedGroupsStore.setState({
      groups: [{ id: 'g1', name: 'Housemates', names: ['Ana', 'Ben'] }],
    });
    const first = makeReceipt({
      id: 'r1',
      items: [
        makeItem({
          id: 'i1',
          name: 'Dinner',
          amountInput: '90',
          assignment: makeAssignment({ p1: 2, p2: 1 }, 1),
        }),
      ],
    });
    const second = makeReceipt({
      id: 'r2',
      items: [
        makeItem({
          id: 'i2',
          name: 'Tea',
          amountInput: '6',
          assignment: equalShares(['p2']),
        }),
      ],
    });
    useReceiptStore.setState({
      people: [
        { id: 'p1', name: 'Ana' },
        { id: 'p2', name: 'Ben' },
      ],
      receipts: [first, second],
      activeReceiptId: 'r2',
    });
    render(<PeopleStep onLoadWorkspace={vi.fn()} />);
    fireEvent.change(screen.getByTestId('people-input'), { target: { value: 'Dee' } });

    fireEvent.click(screen.getByRole('button', { name: 'Remove all' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
    );
    expect(peopleNames()).toEqual(['Ana', 'Ben']);

    fireEvent.click(screen.getByRole('button', { name: 'Remove all' }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove all' }),
    );

    expect(peopleNames()).toEqual([]);
    expect(screen.getByTestId('people-input')).toHaveValue('Dee');
    expect(screen.queryByRole('button', { name: 'Remove all' })).not.toBeInTheDocument();
    expect(useReceiptStore.getState().activeReceiptId).toBe('r2');
    expect(useReceiptStore.getState().receipts).toEqual([
      {
        ...first,
        items: [{ ...first.items[0], assignment: NOBODY }],
      },
      {
        ...second,
        items: [{ ...second.items[0], assignment: NOBODY }],
      },
    ]);
    expect(useSavedGroupsStore.getState().groups).toEqual([
      { id: 'g1', name: 'Housemates', names: ['Ana', 'Ben'] },
    ]);
    fireEvent.click(screen.getByTestId('saved-group-g1'));
    expect(peopleNames()).toEqual(['Ana', 'Ben']);
  });
});
