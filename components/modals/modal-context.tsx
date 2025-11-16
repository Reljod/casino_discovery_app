"use client";

import React, { createContext, useContext, useState, useCallback } from "react";

type ModalType = "casino" | "offer" | null;

interface ModalState {
  type: ModalType;
  id: number | null;
}

interface ModalContextType {
  openCasinoModal: (casinoId: number) => void;
  openOfferModal: (offerId: number) => void;
  closeModal: () => void;
  goBack: () => void;
  canGoBack: boolean;
  currentModal: ModalState;
  history: ModalState[];
}

const ModalContext = createContext<ModalContextType | undefined>(undefined);

export function ModalProvider({ children }: { children: React.ReactNode }) {
  const [history, setHistory] = useState<ModalState[]>([]);
  const [currentModal, setCurrentModal] = useState<ModalState>({
    type: null,
    id: null,
  });

  const openCasinoModal = useCallback((casinoId: number) => {
    const newState: ModalState = { type: "casino", id: casinoId };
    setHistory((prev) => [...prev, currentModal]);
    setCurrentModal(newState);
  }, [currentModal]);

  const openOfferModal = useCallback((offerId: number) => {
    const newState: ModalState = { type: "offer", id: offerId };
    setHistory((prev) => [...prev, currentModal]);
    setCurrentModal(newState);
  }, [currentModal]);

  const closeModal = useCallback(() => {
    setCurrentModal({ type: null, id: null });
    setHistory([]);
  }, []);

  const goBack = useCallback(() => {
    if (history.length > 0) {
      const previousState = history[history.length - 1];
      setCurrentModal(previousState);
      setHistory((prev) => prev.slice(0, -1));
    } else {
      closeModal();
    }
  }, [history, closeModal]);

  const canGoBack = history.length > 0;

  return (
    <ModalContext.Provider
      value={{
        openCasinoModal,
        openOfferModal,
        closeModal,
        goBack,
        canGoBack,
        currentModal,
        history,
      }}
    >
      {children}
    </ModalContext.Provider>
  );
}

export function useModal() {
  const context = useContext(ModalContext);
  if (context === undefined) {
    throw new Error("useModal must be used within a ModalProvider");
  }
  return context;
}

