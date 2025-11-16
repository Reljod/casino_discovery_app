"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { useModal } from "./modal-context";
import {
  useCasinoOffer,
  useCasinoForOffer,
  getStateFullName,
  formatDate,
} from "@/lib/queries/casino-queries";

export function CasinoOfferDetailModal() {
  const { currentModal, closeModal, goBack, openCasinoModal, canGoBack } =
    useModal();
  const isOpen = currentModal.type === "offer" && currentModal.id !== null;
  const offerId = currentModal.id;

  const { data: offer, isLoading: isLoadingOffer } = useCasinoOffer(
    offerId,
    isOpen
  );

  const { data: casino, isLoading: isLoadingCasino } = useCasinoForOffer(
    offerId,
    isOpen
  );

  const handleCasinoClick = () => {
    if (casino) {
      openCasinoModal(casino.id);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && closeModal()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            {canGoBack && (
              <Button
                variant="ghost"
                size="icon"
                onClick={goBack}
                className="h-8 w-8"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
            )}
            <DialogTitle className="flex-1">
              {isLoadingOffer ? "Loading..." : offer?.offerName || "Offer Details"}
            </DialogTitle>
          </div>
          <DialogDescription>
            {offer && `Viewing details for ${offer.offerName}`}
          </DialogDescription>
        </DialogHeader>

        {isLoadingOffer ? (
          <div className="flex items-center justify-center py-8">
            <p className="text-sm text-muted-foreground">Loading offer details...</p>
          </div>
        ) : offer ? (
          <div className="space-y-6">
            {/* Offer Information */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold">Offer Information</h3>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="font-medium text-muted-foreground">Offer Name:</span>
                  <p className="mt-1">{offer.offerName}</p>
                </div>
                {offer.offerType && (
                  <div>
                    <span className="font-medium text-muted-foreground">Offer Type:</span>
                    <p className="mt-1">{offer.offerType}</p>
                  </div>
                )}
                {offer.expectedDeposit !== null && (
                  <div>
                    <span className="font-medium text-muted-foreground">Expected Deposit:</span>
                    <p className="mt-1">${offer.expectedDeposit.toLocaleString()}</p>
                  </div>
                )}
                {offer.expectedBonus !== null && (
                  <div>
                    <span className="font-medium text-muted-foreground">Expected Bonus:</span>
                    <p className="mt-1">${offer.expectedBonus.toLocaleString()}</p>
                  </div>
                )}
                <div>
                  <span className="font-medium text-muted-foreground">Version:</span>
                  <p className="mt-1">{offer.version}</p>
                </div>
                <div>
                  <span className="font-medium text-muted-foreground">Created:</span>
                  <p className="mt-1">{formatDate(offer.createdAt)}</p>
                </div>
                {offer.updatedAt && (
                  <div>
                    <span className="font-medium text-muted-foreground">Updated:</span>
                    <p className="mt-1">{formatDate(offer.updatedAt)}</p>
                  </div>
                )}
              </div>

              {offer.sources && offer.sources.length > 0 && (
                <div>
                  <span className="font-medium text-muted-foreground text-sm">Source URLs:</span>
                  <ul className="mt-2 space-y-1">
                    {offer.sources.map((url, index) => (
                      <li key={index}>
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm text-blue-600 hover:underline flex items-center gap-1"
                        >
                          {url}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Casino Information */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold">Casino Information</h3>
              {isLoadingCasino ? (
                <p className="text-sm text-muted-foreground">Loading casino details...</p>
              ) : casino ? (
                <div
                  onClick={handleCasinoClick}
                  className="p-4 border rounded-lg hover:bg-muted/50 cursor-pointer transition-colors"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <p className="font-medium">{casino.name}</p>
                      <div className="grid grid-cols-2 gap-4 mt-2 text-sm">
                        <div>
                          <span className="text-muted-foreground">State:</span>
                          <span className="ml-2">{getStateFullName(casino.state)}</span>
                        </div>
                        {casino.type && (
                          <div>
                            <span className="text-muted-foreground">Type:</span>
                            <span className="ml-2">{casino.type}</span>
                          </div>
                        )}
                        {casino.code && (
                          <div>
                            <span className="text-muted-foreground">Code:</span>
                            <span className="ml-2">{casino.code}</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      Click to view details
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Failed to load casino details</p>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-center py-8">
            <p className="text-sm text-destructive">Failed to load offer details</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

