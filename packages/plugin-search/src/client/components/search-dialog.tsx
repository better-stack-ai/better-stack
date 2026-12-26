"use client";

import { useEffect, useRef, useState } from "react";
import type { SearchStateControl } from "../search-state";
import type { SearchPluginOverrides } from "../overrides";
import { cn } from "@workspace/ui/lib/utils";
import { useStack } from "@btst/stack/context";
import { Button } from "@workspace/ui/components/button";
import {
	Command,
	CommandInput,
	CommandItem,
	CommandList,
} from "@workspace/ui/components/command";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@workspace/ui/components/dialog";
import { SearchPagination, SearchStatus } from "./search-results";
import { SourceFilter } from "./source-filter";
import { SearchHighlight } from "./search-highlight";
import { useSearchState } from "../hooks";

/** Shared discovery options. Supplying sources fixes the allowed UI scope. */
export interface SearchPresentationProps
	extends Omit<SearchPluginOverrides, "requestTimeoutMs">,
		SearchStateControl {
	/** Fixed provider IDs; URL source filters cannot expand this selection. */
	sources?: readonly string[];
	className?: string;
}

/** Controlled discovery dialog with keyboard selection and router navigation. */
export interface SearchDialogProps extends SearchPresentationProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export function SearchDialog({
	open,
	onOpenChange,
	sources,
	className,
	placeholder = "Search content…",
	emptyMessage,
	renderEmptyAction,
	title = "Search",
	renderResult,
	renderLoading,
	searchState,
	onSearchStateChange,
}: SearchDialogProps) {
	const { router } = useStack();
	const inputRef = useRef<HTMLInputElement>(null);
	const { state, setState, result, fixedSources, loading } = useSearchState({
		sources,
		enabled: open,
		searchState,
		onSearchStateChange,
	});
	const navigate = async (href: string) => {
		if (router?.navigate) await router.navigate(href);
		else window.location.assign(href);
		onOpenChange(false);
	};
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				className={cn(
					"max-h-[calc(100dvh-2rem)] overflow-y-auto motion-reduce:animate-none",
					className,
				)}
				data-testid="search-modal"
			>
				<DialogHeader>
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription>
						Find content across the available sources.
					</DialogDescription>
				</DialogHeader>
				<Command shouldFilter={false} className="h-auto min-w-0">
					<CommandInput
						ref={inputRef}
						aria-label="Search"
						data-testid="search-input"
						placeholder={placeholder}
						value={state.q}
						maxLength={200}
						onValueChange={(q) => setState({ q, page: 1 }, { replace: true })}
					/>
					{!fixedSources && result.data && (
						<div className="p-3">
							<SourceFilter
								sources={result.data.sources}
								value={state.sources}
								onChange={(value) => setState({ sources: value, page: 1 })}
							/>
						</div>
					)}

					<CommandList
						aria-label="Search results"
						aria-busy={loading}
						className="max-h-[min(400px,40dvh)]"
					>
						{!result.error &&
							!loading &&
							result.data?.items.map((item) => (
								<CommandItem
									key={item.key}
									value={item.key}
									aria-label={`${item.title}, ${item.sourceLabel}`}
									data-testid="search-result"
									onSelect={() => void navigate(item.href)}
									className="flex min-w-0 flex-col items-start gap-2 border-b px-4 py-3 [overflow-wrap:anywhere]"
								>
									{renderResult ? (
										renderResult(item, state.q)
									) : (
										<>
											<span className="text-xs text-muted-foreground">
												{item.sourceLabel}
											</span>
											<span className="font-medium">
												<SearchHighlight text={item.title} query={state.q} />
											</span>
											{item.snippet && (
												<span className="text-sm text-muted-foreground">
													<SearchHighlight
														text={item.snippet}
														query={state.q}
													/>
												</span>
											)}
										</>
									)}
								</CommandItem>
							))}
					</CommandList>
				</Command>
				<SearchStatus
					query={state.q}
					data={result.data}
					loading={loading}
					error={result.error}
					emptyMessage={emptyMessage}
					renderEmptyAction={renderEmptyAction}
					onRetry={() => {
						void result.refetch();
						inputRef.current?.focus();
					}}
					renderLoading={renderLoading}
				/>
				{!result.error && state.q.trim() && result.data && (
					<>
						{result.data.truncated && (
							<p className="text-xs text-muted-foreground">
								Showing a limited result window. Refine your query to find more
								content.
							</p>
						)}
						<SearchPagination
							page={state.page}
							hasMore={result.data.hasMore}
							loading={loading}
							onPageChange={(page) => setState({ page })}
						/>
					</>
				)}
			</DialogContent>
		</Dialog>
	);
}

/** Trigger for the shared dialog, including the optional Cmd/Ctrl+K shortcut. */
export interface SearchInputProps extends SearchPresentationProps {
	triggerClassName?: string;
	buttonText?: string;
	/** Disable when a page contains several independently scoped triggers. */
	keyboardShortcut?: boolean;
}

export function SearchInput({
	triggerClassName,
	buttonText = "Search",
	keyboardShortcut = true,
	...props
}: SearchInputProps) {
	const [open, setOpen] = useState(false);
	const [hydrated, setHydrated] = useState(false);
	useEffect(() => setHydrated(true), []);
	const trigger = useRef<HTMLButtonElement>(null);
	const onOpenChange = (nextOpen: boolean) => {
		setOpen(nextOpen);
		if (!nextOpen) requestAnimationFrame(() => trigger.current?.focus());
	};
	useEffect(() => {
		if (!keyboardShortcut) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
				event.preventDefault();
				setOpen(!open);
				if (open) requestAnimationFrame(() => trigger.current?.focus());
			}
		};
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [keyboardShortcut, open]);
	return (
		<>
			<Button
				ref={trigger}
				type="button"
				variant="outline"
				className={triggerClassName}
				data-testid="search-button"
				disabled={!hydrated}
				aria-haspopup="dialog"
				aria-expanded={open}
				onClick={() => setOpen(true)}
			>
				{buttonText}
				{keyboardShortcut && (
					<kbd className="ml-6 text-xs text-muted-foreground">⌘K</kbd>
				)}
			</Button>
			<SearchDialog {...props} open={open} onOpenChange={onOpenChange} />
		</>
	);
}
