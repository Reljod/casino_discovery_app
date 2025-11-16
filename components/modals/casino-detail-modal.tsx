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
  useCasino,
  useCasinoOffers,
  getStateFullName,
  formatDate,
  type CasinoOffer,
} from "@/lib/queries/casino-queries";

export function CasinoDetailModal() {
  const { currentModal, closeModal, goBack, openOfferModal, canGoBack } =
    useModal();
  const isOpen = currentModal.type === "casino" && currentModal.id !== null;
  const casinoId = currentModal.id;

  const { data: casino, isLoading: isLoadingCasino } = useCasino(
    casinoId,
    isOpen
  );

  const { data: offersData, isLoading: isLoadingOffers } = useCasinoOffers(
    casinoId,
    isOpen
  );

  const handleOfferClick = (offerId: number) => {
    openOfferModal(offerId);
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
              {isLoadingCasino ? "Loading..." : casino?.name || "Casino Details"}
            </DialogTitle>
          </div>
          <DialogDescription>
            {casino && `Viewing details for ${casino.name}`}
          </DialogDescription>
        </DialogHeader>

        {isLoadingCasino ? (
          <div className="flex items-center justify-center py-8">
            <p className="text-sm text-muted-foreground">Loading casino details...</p>
          </div>
        ) : casino ? (
          <div className="space-y-6">
            {/* Casino Information */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold">Casino Information</h3>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="font-medium text-muted-foreground">Name:</span>
                  <p className="mt-1">{casino.name}</p>
                </div>
                <div>
                  <span className="font-medium text-muted-foreground">State:</span>
                  <p className="mt-1">{getStateFullName(casino.state)}</p>
                </div>
                {casino.type && (
                  <div>
                    <span className="font-medium text-muted-foreground">Type:</span>
                    <p className="mt-1">{casino.type}</p>
                  </div>
                )}
                {casino.code && (
                  <div>
                    <span className="font-medium text-muted-foreground">Code:</span>
                    <p className="mt-1">{casino.code}</p>
                  </div>
                )}
                <div>
                  <span className="font-medium text-muted-foreground">Version:</span>
                  <p className="mt-1">{casino.version}</p>
                </div>
                <div>
                  <span className="font-medium text-muted-foreground">Created:</span>
                  <p className="mt-1">{formatDate(casino.createdAt)}</p>
                </div>
                {casino.updatedAt && (
                  <div>
                    <span className="font-medium text-muted-foreground">Updated:</span>
                    <p className="mt-1">{formatDate(casino.updatedAt)}</p>
                  </div>
                )}
              </div>

              {casino.sourceUrls && casino.sourceUrls.length > 0 && (
                <div>
                  <span className="font-medium text-muted-foreground text-sm">Source URLs:</span>
                  <ul className="mt-2 space-y-1">
                    {casino.sourceUrls.map((url, index) => (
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

            {/* Related Offers */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold">Related Offers</h3>
              {isLoadingOffers ? (
                <p className="text-sm text-muted-foreground">Loading offers...</p>
              ) : offersData && offersData.items.length > 0 ? (
                <div className="space-y-2">
                  {offersData.items.map((offer) => (
                    <div
                      key={offer.id}
                      onClick={() => handleOfferClick(offer.id)}
                      className="p-4 border rounded-lg hover:bg-muted/50 cursor-pointer transition-colors"
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <p className="font-medium">{offer.offerName}</p>
                          {offer.offerType && (
                            <p className="text-sm text-muted-foreground mt-1">
                              Type: {offer.offerType}
                            </p>
                          )}
                          {(offer.expectedDeposit !== null ||
                            offer.expectedBonus !== null) && (
                            <div className="flex gap-4 mt-2 text-sm">
                              {offer.expectedDeposit !== null && (
                                <span className="text-muted-foreground">
                                  Deposit: ${offer.expectedDeposit.toLocaleString()}
                                </span>
                              )}
                              {offer.expectedBonus !== null && (
                                <span className="text-muted-foreground">
                                  Bonus: ${offer.expectedBonus.toLocaleString()}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground">
                          Click to view details
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No offers found for this casino.</p>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-center py-8">
            <p className="text-sm text-destructive">Failed to load casino details</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

