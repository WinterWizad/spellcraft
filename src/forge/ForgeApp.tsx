import React from 'react';
import SpellDraftEditor from './SpellDraftEditor';
import { loadForged, removeForged, upsertForged, type ForgedSpell } from '../shared/forgedSpell';

type Props = {
  active: boolean;
  onSave: (spell: ForgedSpell) => void;
  onDelete: (id: string) => void;
};

export default function ForgeApp({ active, onSave, onDelete }: Props) {
  const handleSave = (draft: any) => {
    // Save draft to localStorage
    const drafts = JSON.parse(localStorage.getItem('spellcraft.drafts') || '[]');
    drafts.push(draft);
    localStorage.setItem('spellcraft.drafts', JSON.stringify(drafts));
  };
  
  const handleClose = () => {
    onDelete(""); // close the forge
  };
  
  return (
    <SpellDraftEditor
      onSave={handleSave}
      onClose={handleClose}
    />
  );
}