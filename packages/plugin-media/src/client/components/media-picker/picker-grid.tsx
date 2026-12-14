"use client";

import { Check } from "lucide-react";
import type { SerializedAsset } from "../../../types";
import { PickerThumbnail } from "./asset-thumbnail";
import { formatBytes, matchesAccept } from "./utils";

export function AssetSummary({
	asset,
	selected,
}: {
	asset: SerializedAsset;
	selected: boolean;
}) {
	return (
		<>
			{/* Name + size */}
			<div className="mt-1 px-0.5">
				<p
					className="truncate text-xs font-medium leading-tight"
					title={asset.originalName}
				>
					{asset.originalName}
				</p>{" "}
				<p className="text-[10px] text-muted-foreground">
					{formatBytes(asset.size)}
				</p>
			</div>

			{/* Selection indicator */}
			{selected && (
				<div className="absolute right-1 top-1 rounded-full bg-primary p-0.5 text-primary-foreground">
					<Check className="size-3" />
				</div>
			)}
		</>
	);
}

export interface MediaPickerGridProps<T extends SerializedAsset> {
	/** Already authorized for the current viewer by the host. */
	assets: readonly T[];
	selectedIds?: readonly string[];
	accept?: string[];
	onSelect: (asset: T) => void;
}

/** Controlled selection for apps that own their folder, search and upload flows. */
export function MediaPickerGrid<T extends SerializedAsset>({
	assets,
	selectedIds = [],
	accept,
	onSelect,
}: MediaPickerGridProps<T>) {
	return (
		<div
			className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
			data-slot="media-picker-grid"
		>
			{assets
				.filter((asset) => matchesAccept(asset.mimeType, accept))
				.map((asset) => {
					const selected = selectedIds.includes(asset.id);
					return (
						<button
							key={asset.id}
							type="button"
							className="relative min-w-0 rounded-md border bg-muted/30 p-1 text-left hover:border-ring aria-pressed:ring-1 aria-pressed:ring-ring"
							aria-label={`${asset.originalName} ${formatBytes(asset.size)}`}
							aria-pressed={selected}
							onClick={() => onSelect(asset)}
						>
							<PickerThumbnail asset={asset} />
							<AssetSummary asset={asset} selected={selected} />
						</button>
					);
				})}
		</div>
	);
}
