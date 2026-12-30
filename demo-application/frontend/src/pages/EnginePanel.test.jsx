import React from 'react';
import {render,screen,fireEvent} from '@testing-library/react';
import {it,expect} from 'vitest';
import {EnginePanel,useEngineSettings} from './EnginePanel';

function Panel() {
  return <EnginePanel engine={useEngineSettings()} onChange={()=>{}} />;
}

it('persists only preferences, pauses dependents and restores their previous settings',()=>{
  localStorage.clear();
  const panel = render(<Panel/>);
  const open = () => fireEvent.click(screen.getByText('Engine configuration'));
  open();
  const sw = name=>screen.getByRole('switch',{name});
  expect(screen.getAllByRole('switch',{checked:true})).toHaveLength(13);
  expect(sw('Schema pruning').checked).toBe(false);
  expect(sw('Enhanced Accuracy').checked).toBe(false);
  fireEvent.click(sw('Enhanced Accuracy'));
  fireEvent.click(sw('Compiler validation'));
  expect(sw('Auto-refinement').disabled).toBe(true);
  expect(sw('Targeted inspection').disabled).toBe(true);
  panel.unmount();
  render(<Panel/>);
  open();
  expect(sw('Enhanced Accuracy').checked).toBe(true);
  expect(sw('Compiler validation').checked).toBe(false);
  fireEvent.click(sw('Compiler validation'));
  expect(sw('Targeted inspection').checked).toBe(true);
  fireEvent.click(sw('Relevance ranking'));
  expect(sw('Schema reordering').disabled).toBe(true);
  fireEvent.click(screen.getByText('Restore defaults'));
  expect(sw('Enhanced Accuracy').checked).toBe(false);
  expect(sw('Schema reordering').checked).toBe(true);
  localStorage.clear();
});

it('allows all fifteen preferences to change and restores the saved retry limit',()=>{
  localStorage.clear();
  const panel=render(<Panel/>);
  fireEvent.click(screen.getByText('Engine configuration'));
  const controls=screen.getAllByRole('switch');
  expect(controls).toHaveLength(15);
  for(const control of controls){
    const before=control.checked;
    fireEvent.click(control);
    expect(control.checked).toBe(!before);
    fireEvent.click(control);
    expect(control.checked).toBe(before);
  }
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'4'}});
  panel.unmount();
  render(<Panel/>);
  fireEvent.click(screen.getByText('Engine configuration'));
  expect(screen.getByRole('combobox').value).toBe('4');
  fireEvent.click(screen.getByText('Restore defaults'));
  expect(screen.getByRole('combobox').value).toBe('2');
  localStorage.clear();
});
