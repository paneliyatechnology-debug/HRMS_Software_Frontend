'use client';

import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { AIChatPanel } from './AIChatPanel';
import { AIFloatingButton } from './AIFloatingButton';

export const AIAssistant: React.FC = () => {
  const { isAuthenticated, user, planStatus } = useAuth();

  if (!isAuthenticated || !user?.id) return null;
  const roleUpper = String(user.role || '').toUpperCase();
  const allowed =
    roleUpper === 'SUPER_ADMIN' ||
    (planStatus.checked &&
      planStatus.premium &&
      (planStatus.features.length === 0 || planStatus.features.includes('ai_assistant')));

  if (!allowed) return null;

  return (
    <>
      <AIFloatingButton />
      <AIChatPanel />
    </>
  );
};
