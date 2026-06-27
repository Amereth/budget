<script lang="ts">
	import { goto } from '$app/navigation'
	import { authClient } from '$lib/auth-client'
	import { compareAbsAmount, formatAmount as formatExactAmount, plusAmount } from '$lib/amount'
	import {
		Check,
		ChevronRight,
		ChevronsDown,
		ChevronsUp,
		Cog,
		Grip,
		LogOut,
		Pencil,
		Trash2,
		X
	} from 'lucide-svelte'
	import { onMount, tick } from 'svelte'
	import {
		createBucket,
		createBucketGroup,
		deleteBucket,
		setBucketGroup,
		updateBucket
	} from './buckets.remote'

	import type { PageData } from './$types'

	let { data }: { data: PageData } = $props()
	let isGroupEditMode = $state(false)
	let draggedBucketId = $state<number | null>(null)
	let activeDropTargetKey = $state<string | null>(null)
	let editingBucketId = $state<number | null>(null)
	let editingBucketTagIds = $state<number[]>([])
	let activeFilterTagIds = $state<number[]>([])
	let activeFilterCurrencyKeys = $state<string[]>([])
	let activeFilterOwnerId = $state<string | null>(null)
	let bucketMoveForm: HTMLFormElement | undefined
	let pendingBucketMove = $state({
		bucketId: '',
		groupId: ''
	})
	let createBucketMessage = $state('')
	let createBucketGroupMessage = $state('')
	let bucketMessage = $state('')
	let bucketMoveError = $state('')
	let bucketMoveErrorBucketId = $state<number | null>(null)
	let bucketDisclosureCount = $state(0)
	let openBucketDisclosureCount = $state(0)
	let numberLocale = $state('en-US')

	const bucketDisclosureElements = new Map<string, HTMLDetailsElement>()
	const integerNumberFormatter = $derived(
		new Intl.NumberFormat(numberLocale, {
			maximumFractionDigits: 0,
			useGrouping: true
		})
	)
	const decimalSeparator = $derived(
		new Intl.NumberFormat(numberLocale)
			.formatToParts(1.1)
			.find((part) => part.type === 'decimal')?.value ?? '.'
	)
	const minusSign = $derived(
		new Intl.NumberFormat(numberLocale)
			.formatToParts(-1)
			.find((part) => part.type === 'minusSign')?.value ?? '-'
	)
	const localizedDigits = $derived(buildLocalizedDigits(numberLocale))

	onMount(() => {
		numberLocale = navigator.language || 'en-US'
	})

	const bucketKindLabels = {
		card: 'Card',
		cash: 'Cash',
		bank: 'Bank',
		crypto_wallet: 'Crypto wallet',
		exchange: 'Exchange',
		savings: 'Savings',
		other: 'Other'
	}

	type BucketGroup = PageData['bucketGroups'][number]
	type Bucket = PageData['buckets'][number]

	type BucketGroupOption = BucketGroup & {
		bucketCount: number
		depth: number
		label: string
		path: string
		totalBucketCount: number
	}

	type BucketGroupNode = BucketGroupOption & {
		buckets: Bucket[]
		children: BucketGroupNode[]
	}

	type BucketGroupTree = {
		groups: BucketGroupNode[]
		ungroupedBuckets: Bucket[]
	}

	type CurrencyOption = {
		key: string
		assetCode: string
		assetNetwork: string | null
		label: string
	}

	type CurrencyTotal = CurrencyOption & {
		amount: string
	}

	const buckets = $derived(Array.isArray(data.buckets) ? data.buckets : [])
	const bucketGroups = $derived(Array.isArray(data.bucketGroups) ? data.bucketGroups : [])
	const bucketTags = $derived(Array.isArray(data.bucketTags) ? data.bucketTags : [])
	const users = $derived(Array.isArray(data.users) ? data.users : [])
	const currentUserId = $derived(data.currentUserId ?? null)
	const bucketGroupOptions = $derived(buildBucketGroupOptions(bucketGroups, buckets))
	const bucketGroupTree = $derived(buildBucketGroupTree(bucketGroupOptions, buckets))
	const activeFilterTags = $derived(Array.isArray(activeFilterTagIds) ? activeFilterTagIds : [])
	const activeFilterCurrencies = $derived(
		Array.isArray(activeFilterCurrencyKeys) ? activeFilterCurrencyKeys : []
	)
	const bucketCurrencyOptions = $derived(buildCurrencyOptions(buckets))
	const filteredBuckets = $derived(
		filterBuckets(buckets, activeFilterTags, activeFilterOwnerId, activeFilterCurrencies)
	)
	const bucketCurrencyTotals = $derived(buildCurrencyTotals(filteredBuckets))
	const filteredBucketGroupOptions = $derived(
		buildBucketGroupOptions(bucketGroups, filteredBuckets)
	)
	const filteredBucketGroupTree = $derived(
		buildBucketGroupTree(filteredBucketGroupOptions, filteredBuckets)
	)
	const visibleBucketGroupTree = $derived(
		activeFilterTags.length === 0 &&
			activeFilterCurrencies.length === 0 &&
			activeFilterOwnerId === null
			? bucketGroupTree
			: pruneEmptyBucketGroupTree(filteredBucketGroupTree)
	)
	const hasOpenBucketDisclosures = $derived(openBucketDisclosureCount > 0)
	const bucketDisclosureToggleLabel = $derived(
		hasOpenBucketDisclosures ? 'Close all groups' : 'Open all groups'
	)

	function formatBalance(balance: {
		amount: string
		assetCode: string
		assetNetwork: string | null
	}) {
		const network = balance.assetNetwork ? ` ${balance.assetNetwork}` : ''

		return `${formatDisplayAmount(balance.amount)} ${balance.assetCode}${network}`
	}

	function formatInteger(value: number) {
		return integerNumberFormatter.format(value)
	}

	function buildLocalizedDigits(locale: string) {
		const digitFormatter = new Intl.NumberFormat(locale, { useGrouping: false })

		return Array.from({ length: 10 }, (_, digit) => digitFormatter.format(digit))
	}

	function localizeDigits(value: string) {
		return value.replace(/\d/g, (digit) => localizedDigits[Number(digit)] ?? digit)
	}

	function formatDisplayAmount(value: string) {
		const exactAmount = formatExactAmount(value)
		const amountParts = exactAmount.match(/^([+-]?)(\d+)(?:\.(\d+))?$/)

		if (!amountParts) {
			return new Intl.NumberFormat(numberLocale).format(Number(exactAmount))
		}

		const [, sign, integerPart, fractionPart] = amountParts
		const normalizedIntegerPart = integerPart.replace(/^0+(?=\d)/, '') || '0'
		const formattedInteger = integerNumberFormatter.format(BigInt(normalizedIntegerPart))
		const formattedSign = sign === '-' ? minusSign : ''
		const formattedFraction = fractionPart ? `${decimalSeparator}${localizeDigits(fractionPart)}` : ''

		return `${formattedSign}${formattedInteger}${formattedFraction}`
	}

	function getCurrencyKey(assetCode: string, assetNetwork: string | null) {
		return assetNetwork ? `${assetCode}:${assetNetwork}` : assetCode
	}

	function getBalanceCurrencyKey(balance: Bucket['balance']) {
		return balance ? getCurrencyKey(balance.assetCode, balance.assetNetwork) : null
	}

	function formatCurrencyLabel(assetCode: string, assetNetwork: string | null) {
		return assetNetwork ? `${assetCode} ${assetNetwork}` : assetCode
	}

	function buildCurrencyOptions(buckets: Bucket[]): CurrencyOption[] {
		const currenciesByKey = new Map<string, CurrencyOption>()

		for (const bucket of buckets) {
			if (!bucket.balance) {
				continue
			}

			const key = getCurrencyKey(bucket.balance.assetCode, bucket.balance.assetNetwork)

			if (!currenciesByKey.has(key)) {
				currenciesByKey.set(key, {
					key,
					assetCode: bucket.balance.assetCode,
					assetNetwork: bucket.balance.assetNetwork,
					label: formatCurrencyLabel(bucket.balance.assetCode, bucket.balance.assetNetwork)
				})
			}
		}

		return [...currenciesByKey.values()].sort(
			(firstCurrency, secondCurrency) =>
				firstCurrency.assetCode.localeCompare(secondCurrency.assetCode) ||
				(firstCurrency.assetNetwork ?? '').localeCompare(secondCurrency.assetNetwork ?? '')
		)
	}

	function buildCurrencyTotals(buckets: Bucket[]): CurrencyTotal[] {
		const totalsByKey = new Map<string, CurrencyTotal>()

		for (const bucket of buckets) {
			if (!bucket.balance) {
				continue
			}

			const key = getCurrencyKey(bucket.balance.assetCode, bucket.balance.assetNetwork)
			const total = totalsByKey.get(key)

			if (total) {
				total.amount = formatExactAmount(plusAmount(total.amount, bucket.balance.amount))
				continue
			}

			totalsByKey.set(key, {
				key,
				assetCode: bucket.balance.assetCode,
				assetNetwork: bucket.balance.assetNetwork,
				label: formatCurrencyLabel(bucket.balance.assetCode, bucket.balance.assetNetwork),
				amount: formatExactAmount(bucket.balance.amount)
			})
		}

		return [...totalsByKey.values()].sort(
			(firstTotal, secondTotal) =>
				compareAbsAmount(secondTotal.amount, firstTotal.amount) ||
				firstTotal.assetCode.localeCompare(secondTotal.assetCode) ||
				(firstTotal.assetNetwork ?? '').localeCompare(secondTotal.assetNetwork ?? '')
		)
	}

	function getBucketGroupBuckets(group: BucketGroupNode): Bucket[] {
		return [
			...group.buckets,
			...group.children.flatMap((childGroup) => getBucketGroupBuckets(childGroup))
		]
	}

	function buildBucketGroupTotals(group: BucketGroupNode) {
		return buildCurrencyTotals(getBucketGroupBuckets(group))
	}

	function formatCurrencyTotal(total: CurrencyTotal) {
		return `${formatDisplayAmount(total.amount)} ${total.label}`
	}

	function getOwnerTagColor(color: string | null | undefined) {
		const normalizedColor = color?.trim().toUpperCase() ?? ''

		return /^#[0-9A-F]{6}$/.test(normalizedColor) ? normalizedColor : '#57534F'
	}

	function getOwnerTagTextColor(color: string | null | undefined) {
		const tagColor = getOwnerTagColor(color)
		const red = Number.parseInt(tagColor.slice(1, 3), 16) / 255
		const green = Number.parseInt(tagColor.slice(3, 5), 16) / 255
		const blue = Number.parseInt(tagColor.slice(5, 7), 16) / 255
		const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue

		return luminance > 0.58 ? '#181716' : '#FFFFFF'
	}

	function getBucketOwnerSortRank(bucket: Bucket) {
		if (currentUserId !== null && bucket.ownerId === currentUserId) {
			return 0
		}

		if (bucket.ownerId !== null) {
			return 1
		}

		return 2
	}

	function compareBucketsByOwner(first: Bucket, second: Bucket) {
		const rankDifference = getBucketOwnerSortRank(first) - getBucketOwnerSortRank(second)

		if (rankDifference !== 0) {
			return rankDifference
		}

		const ownerDifference = (first.owner?.name ?? '').localeCompare(second.owner?.name ?? '')

		if (ownerDifference !== 0) {
			return ownerDifference
		}

		return (first.name ?? '').localeCompare(second.name ?? '')
	}

	function buildBucketGroupOptions(groups: BucketGroup[], buckets: Bucket[]): BucketGroupOption[] {
		const bucketsByGroupId = new Map<number, number>()
		const childrenByParentId = new Map<number | null, BucketGroup[]>()

		for (const bucket of buckets) {
			if (bucket.groupId === null) {
				continue
			}

			bucketsByGroupId.set(bucket.groupId, (bucketsByGroupId.get(bucket.groupId) ?? 0) + 1)
		}

		for (const group of groups) {
			const parentGroupId = group.parentGroupId ?? null
			const siblings = childrenByParentId.get(parentGroupId) ?? []
			siblings.push(group)
			childrenByParentId.set(parentGroupId, siblings)
		}

		for (const siblings of childrenByParentId.values()) {
			siblings.sort((first, second) => first.name.localeCompare(second.name))
		}

		const options: BucketGroupOption[] = []
		const seenGroupIds = new Set<number>()

		function walk(group: BucketGroup, depth: number, parentPath: string): number {
			if (seenGroupIds.has(group.id)) {
				return 0
			}

			seenGroupIds.add(group.id)

			const bucketCount = bucketsByGroupId.get(group.id) ?? 0
			const path = parentPath ? `${parentPath} / ${group.name}` : group.name
			const option: BucketGroupOption = {
				...group,
				bucketCount,
				depth,
				label: `${'- '.repeat(depth)}${group.name}`,
				path,
				totalBucketCount: bucketCount
			}

			options.push(option)

			for (const childGroup of childrenByParentId.get(group.id) ?? []) {
				option.totalBucketCount += walk(childGroup, depth + 1, path)
			}

			return option.totalBucketCount
		}

		for (const rootGroup of childrenByParentId.get(null) ?? []) {
			walk(rootGroup, 0, '')
		}

		for (const group of groups) {
			if (!seenGroupIds.has(group.id)) {
				walk(group, 0, '')
			}
		}

		return options
	}

	function buildBucketGroupTree(
		groupOptions: BucketGroupOption[],
		buckets: Bucket[]
	): BucketGroupTree {
		const bucketsByGroupId = new Map<number | null, Bucket[]>()

		for (const bucket of buckets) {
			const groupId = bucket.groupId ?? null
			const groupBuckets = bucketsByGroupId.get(groupId) ?? []
			groupBuckets.push(bucket)
			bucketsByGroupId.set(groupId, groupBuckets)
		}

		const nodesById = new Map<number, BucketGroupNode>()

		for (const group of groupOptions) {
			nodesById.set(group.id, {
				...group,
				buckets: (bucketsByGroupId.get(group.id) ?? []).toSorted(compareBucketsByOwner),
				children: []
			})
		}

		const groups: BucketGroupNode[] = []

		for (const group of groupOptions) {
			const node = nodesById.get(group.id)

			if (!node) {
				continue
			}

			const parentNode =
				group.parentGroupId === null ? undefined : nodesById.get(group.parentGroupId)

			if (parentNode && parentNode.id !== node.id) {
				parentNode.children.push(node)
			} else {
				groups.push(node)
			}
		}

		return {
			groups,
			ungroupedBuckets: (bucketsByGroupId.get(null) ?? []).toSorted(compareBucketsByOwner)
		}
	}

	function pruneEmptyBucketGroupTree(tree: BucketGroupTree): BucketGroupTree {
		function pruneGroups(groups: BucketGroupNode[]): BucketGroupNode[] {
			return groups
				.map((group) => ({
					...group,
					children: pruneGroups(group.children)
				}))
				.filter((group) => group.buckets.length > 0 || group.children.length > 0)
		}

		return {
			groups: pruneGroups(tree.groups),
			ungroupedBuckets: tree.ungroupedBuckets
		}
	}

	function filterBuckets(
		buckets: Bucket[],
		tagIds: number[],
		ownerId: string | null,
		currencyKeys: string[]
	) {
		const filterTagIds = Array.isArray(tagIds) ? tagIds : []
		const filterCurrencyKeys = Array.isArray(currencyKeys) ? currencyKeys : []

		if (filterTagIds.length === 0 && filterCurrencyKeys.length === 0 && ownerId === null) {
			return buckets
		}

		return buckets.filter((bucket) => {
			if (ownerId !== null && bucket.ownerId !== ownerId) {
				return false
			}

			if (filterCurrencyKeys.length > 0) {
				const bucketCurrencyKey = getBalanceCurrencyKey(bucket.balance)

				if (!bucketCurrencyKey || !filterCurrencyKeys.includes(bucketCurrencyKey)) {
					return false
				}
			}

			if (filterTagIds.length === 0) {
				return true
			}

			const bucketTagIds = new Set(bucket.tags.map((tag) => tag.id))
			return filterTagIds.every((tagId) => bucketTagIds.has(tagId))
		})
	}

	function getDropTargetKey(groupId: number | null) {
		return groupId === null ? 'ungrouped' : `group-${groupId}`
	}

	function isActiveDropTarget(groupId: number | null) {
		return activeDropTargetKey === getDropTargetKey(groupId)
	}

	function toggleGroupEditMode() {
		isGroupEditMode = !isGroupEditMode
		draggedBucketId = null
		activeDropTargetKey = null
		editingBucketId = null
		editingBucketTagIds = []
		clearBucketMessage()
	}

	function startBucketEdit(bucket: Bucket) {
		isGroupEditMode = false
		draggedBucketId = null
		activeDropTargetKey = null
		editingBucketId = bucket.id
		editingBucketTagIds = bucket.tags.map((tag) => tag.id)
		clearBucketMessage()
	}

	function cancelBucketEdit() {
		editingBucketId = null
		editingBucketTagIds = []
		clearBucketMessage()
	}

	function clearCreateBucketMessage() {
		createBucketMessage = ''
	}

	function clearCreateBucketGroupMessage() {
		createBucketGroupMessage = ''
	}

	function clearBucketMessage() {
		bucketMessage = ''
		bucketMoveError = ''
		bucketMoveErrorBucketId = null
	}

	function isEditingBucket(bucket: Bucket) {
		return editingBucketId === bucket.id
	}

	function isBucketEditTagActive(tagId: number) {
		return editingBucketTagIds.includes(tagId)
	}

	function addBucketEditTag(tagId: number) {
		if (editingBucketTagIds.includes(tagId)) {
			return
		}

		editingBucketTagIds = [...editingBucketTagIds, tagId]
	}

	function removeBucketEditTag(tagId: number) {
		editingBucketTagIds = editingBucketTagIds.filter((activeTagId) => activeTagId !== tagId)
	}

	function toggleTagFilter(tagId: number) {
		activeFilterTagIds = activeFilterTags.includes(tagId)
			? activeFilterTags.filter((activeTagId) => activeTagId !== tagId)
			: [...activeFilterTags, tagId]
	}

	function toggleCurrencyFilter(currencyKey: string) {
		activeFilterCurrencyKeys = activeFilterCurrencies.includes(currencyKey)
			? activeFilterCurrencies.filter((activeCurrencyKey) => activeCurrencyKey !== currencyKey)
			: [...activeFilterCurrencies, currencyKey]
	}

	function toggleOwnerFilter(userId: string) {
		activeFilterOwnerId = activeFilterOwnerId === userId ? null : userId
	}

	function updateBucketDisclosureState() {
		bucketDisclosureCount = bucketDisclosureElements.size
		openBucketDisclosureCount = Array.from(bucketDisclosureElements.values()).filter(
			(details) => details.open
		).length
	}

	function registerBucketDisclosure(node: HTMLDetailsElement, key: string) {
		let currentKey = key
		const handleToggle = () => updateBucketDisclosureState()

		bucketDisclosureElements.set(currentKey, node)
		node.addEventListener('toggle', handleToggle)
		updateBucketDisclosureState()

		return {
			update(nextKey: string) {
				if (nextKey === currentKey) {
					return
				}

				bucketDisclosureElements.delete(currentKey)
				currentKey = nextKey
				bucketDisclosureElements.set(currentKey, node)
				updateBucketDisclosureState()
			},
			destroy() {
				node.removeEventListener('toggle', handleToggle)
				bucketDisclosureElements.delete(currentKey)
				updateBucketDisclosureState()
			}
		}
	}

	function toggleBucketDisclosures() {
		const nextOpen = !hasOpenBucketDisclosures

		for (const details of bucketDisclosureElements.values()) {
			details.open = nextOpen
		}

		updateBucketDisclosureState()
	}

	function handleBucketDragStart(event: DragEvent, bucket: Bucket) {
		if (!isGroupEditMode) {
			return
		}

		draggedBucketId = bucket.id
		event.dataTransfer?.setData('application/x-budget-bucket-id', String(bucket.id))
		event.dataTransfer?.setData('text/plain', String(bucket.id))

		if (event.dataTransfer) {
			event.dataTransfer.effectAllowed = 'move'
		}
	}

	function handleBucketDragEnd() {
		draggedBucketId = null
		activeDropTargetKey = null
	}

	function getDraggedBucketId(event: DragEvent) {
		const rawBucketId =
			event.dataTransfer?.getData('application/x-budget-bucket-id') ||
			event.dataTransfer?.getData('text/plain') ||
			(draggedBucketId === null ? '' : String(draggedBucketId))
		const bucketId = Number(rawBucketId)

		return Number.isInteger(bucketId) && bucketId > 0 ? bucketId : null
	}

	function handleBucketDragOver(event: DragEvent, groupId: number | null) {
		if (!isGroupEditMode || draggedBucketId === null) {
			return
		}

		event.preventDefault()
		activeDropTargetKey = getDropTargetKey(groupId)

		if (event.dataTransfer) {
			event.dataTransfer.dropEffect = 'move'
		}
	}

	async function handleBucketDrop(event: DragEvent, groupId: number | null) {
		if (!isGroupEditMode) {
			return
		}

		event.preventDefault()
		clearBucketMessage()

		const bucketId = getDraggedBucketId(event)
		draggedBucketId = null
		activeDropTargetKey = null

		if (bucketId === null) {
			return
		}

		const bucket = buckets.find((candidate) => candidate.id === bucketId)

		if (!bucket || bucket.groupId === groupId) {
			return
		}

		pendingBucketMove = {
			bucketId: String(bucketId),
			groupId: groupId === null ? '' : String(groupId)
		}

		await tick()
		bucketMoveForm?.requestSubmit()
	}

	async function signOut() {
		await authClient.signOut()
		await goto('/login', { invalidateAll: true })
	}
</script>

<svelte:head>
	<title>Buckets · Budget</title>
	<meta name="description" content="Budget buckets" />
</svelte:head>

{#snippet bucketRow(bucket: Bucket)}
	{@const bucketName = bucket.name ?? ''}
	{@const isEditing = isEditingBucket(bucket)}
	{@const updateBucketFormId = `update-bucket-${bucket.id}`}
	{@const editBucketForm = updateBucket.for(bucket.id)}
	{@const removeBucketForm = deleteBucket.for(bucket.id)}
	{@const activeEditTags = bucketTags.filter((tag) => isBucketEditTagActive(tag.id))}
	{@const inactiveEditTags = bucketTags.filter((tag) => !isBucketEditTagActive(tag.id))}

	<li
		draggable={isGroupEditMode && !isEditing}
		ondragstart={(event) => handleBucketDragStart(event, bucket)}
		ondragend={handleBucketDragEnd}
		class={`${isEditing ? 'px-4 py-2' : 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-1 pl-10 pr-4'} ${isGroupEditMode && !isEditing ? 'cursor-grab select-none border-l-2 border-l-emerald-400/60 active:cursor-grabbing' : ''} ${draggedBucketId === bucket.id ? 'opacity-50' : ''}`}
	>
		{#if isEditing}
			<form
				{...editBucketForm.enhance(async (bucketForm) => {
					clearBucketMessage()

					if ((await bucketForm.submit()) && bucketForm.result?.success) {
						editingBucketId = null
						editingBucketTagIds = []
						bucketMessage = 'Bucket saved.'
					}
				})}
				id={updateBucketFormId}
			></form>
			<input form={updateBucketFormId} type="hidden" name="id" value={bucket.id} />
			{#each editingBucketTagIds as tagId}
				<input form={updateBucketFormId} type="hidden" name="tagId[]" value={tagId} />
			{/each}

			<div class="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
				<div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
					<input
						form={updateBucketFormId}
						name="name"
						value={bucket.name ?? ''}
						aria-label="Bucket name"
						class="h-10 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					/>

					<select
						form={updateBucketFormId}
						name="ownerId"
						aria-label="Bucket owner"
						class="h-10 w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					>
						<option value="shared" selected={bucket.ownerId === null}>Shared</option>
						{#each users as user}
							<option value={user.id} selected={bucket.ownerId === user.id}>{user.name}</option>
						{/each}
					</select>
				</div>

				<div class="flex flex-wrap gap-2 lg:justify-end">
					<button
						form={updateBucketFormId}
						type="submit"
						aria-label={bucketName ? `Save ${bucketName}` : 'Save bucket'}
						disabled={!!editBucketForm.pending}
						class="grid h-8 min-w-8 place-items-center rounded-md border border-emerald-700 px-2 text-sm font-semibold text-emerald-200 transition hover:border-emerald-400 hover:text-emerald-100 focus:outline-none focus:ring-4 focus:ring-emerald-400/40 disabled:cursor-not-allowed disabled:opacity-70"
					>
						{#if editBucketForm.pending}
							Saving
						{:else}
							<Check class="h-4 w-4" aria-hidden="true" />
						{/if}
					</button>

					<button
						type="button"
						aria-label={bucketName ? `Cancel editing ${bucketName}` : 'Cancel editing bucket'}
						onclick={cancelBucketEdit}
						class="grid h-8 w-8 place-items-center rounded-md border border-zinc-700 text-zinc-100 transition hover:border-zinc-500 hover:text-white focus:outline-none focus:ring-4 focus:ring-emerald-400/20"
					>
						<X class="h-4 w-4" aria-hidden="true" />
					</button>

					<form
						{...removeBucketForm.enhance(async (bucketForm) => {
							clearBucketMessage()

							if ((await bucketForm.submit()) && bucketForm.result?.success) {
								editingBucketId = null
								editingBucketTagIds = []
								bucketMessage = 'Bucket deleted.'
							}
						})}
					>
						<input type="hidden" name="id" value={bucket.id} />
						<button
							type="submit"
							aria-label={bucketName ? `Delete ${bucketName}` : 'Delete bucket'}
							disabled={!bucket.canDelete || !!removeBucketForm.pending}
							title={bucket.deleteBlockReason || 'Delete bucket'}
							class="grid h-8 min-w-8 place-items-center rounded-md border border-red-800/70 px-2 text-sm font-semibold text-red-200 transition hover:border-red-400 hover:text-red-100 focus:outline-none focus:ring-4 focus:ring-red-400/20 disabled:cursor-not-allowed disabled:border-zinc-800 disabled:text-zinc-600"
						>
							{#if removeBucketForm.pending}
								Deleting
							{:else}
								<Trash2 class="h-4 w-4" aria-hidden="true" />
							{/if}
						</button>
					</form>
				</div>
			</div>

			{#if editBucketForm.fields.allIssues()?.[0] || removeBucketForm.fields.allIssues()?.[0]}
				<p
					class="mt-2 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100"
				>
					{editBucketForm.fields.allIssues()?.[0]?.message ??
						removeBucketForm.fields.allIssues()?.[0]?.message}
				</p>
			{/if}

			<div class="mt-3 grid gap-3 sm:grid-cols-2">
				<section class="min-w-0 rounded-md border border-zinc-800 bg-zinc-950/60 p-3">
					<p class="text-xs font-semibold uppercase text-zinc-500">Active tags</p>
					{#if activeEditTags.length === 0}
						<p class="mt-2 text-sm text-zinc-500">No active tags.</p>
					{:else}
						<div class="mt-2 flex flex-wrap gap-2">
							{#each activeEditTags as tag}
								<button
									type="button"
									onclick={() => removeBucketEditTag(tag.id)}
									class="rounded-md border border-emerald-700 px-2.5 py-1 text-sm font-medium text-emerald-200 transition hover:border-emerald-400 hover:text-emerald-100 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
								>
									{tag.name}
								</button>
							{/each}
						</div>
					{/if}
				</section>

				<section class="min-w-0 rounded-md border border-zinc-800 bg-zinc-950/60 p-3">
					<p class="text-xs font-semibold uppercase text-zinc-500">Available tags</p>
					{#if inactiveEditTags.length === 0}
						<p class="mt-2 text-sm text-zinc-500">No available tags.</p>
					{:else}
						<div class="mt-2 flex flex-wrap gap-2">
							{#each inactiveEditTags as tag}
								<button
									type="button"
									onclick={() => addBucketEditTag(tag.id)}
									class="rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-sm font-medium text-zinc-300 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/20"
								>
									{tag.name}
								</button>
							{/each}
						</div>
					{/if}
				</section>
			</div>
		{:else}
			<div class="min-w-0">
				<div class="flex min-w-0 flex-wrap items-center gap-2">
					{#if bucket.owner}
						<span
							class="shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold"
							style={`background-color: ${getOwnerTagColor(bucket.owner.color)}; color: ${getOwnerTagTextColor(bucket.owner.color)}`}
						>
							{bucket.owner.name}
						</span>
					{/if}
					<h3 class="min-w-0 truncate text-sm font-semibold text-white">{bucket.name}</h3>
				</div>

				{#if removeBucketForm.fields.allIssues()?.[0] || bucketMoveErrorBucketId === bucket.id}
					<p
						class="mt-2 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100"
					>
						{removeBucketForm.fields.allIssues()?.[0]?.message ?? bucketMoveError}
					</p>
				{/if}
			</div>

			<div class="flex min-w-0 items-center justify-end gap-2">
				<div class="min-w-0 text-right">
					{#if !bucket.balance}
						<span class="px-2.5 text-sm font-medium text-zinc-100">-</span>
					{:else}
						<span
							class="block max-w-[45vw] truncate px-2.5 text-sm font-medium text-zinc-100 sm:max-w-none"
						>
							{formatBalance(bucket.balance)}
						</span>
					{/if}
				</div>

				<button
					type="button"
					aria-label={bucketName ? `Edit ${bucketName}` : 'Edit bucket'}
					onclick={() => startBucketEdit(bucket)}
					class="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-zinc-700 text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
				>
					<Pencil class="h-4 w-4" aria-hidden="true" />
				</button>
			</div>
		{/if}
	</li>
{/snippet}

{#snippet bucketGroupSection(group: BucketGroupNode)}
	{@const groupTotals = buildBucketGroupTotals(group)}
	<details
		open
		use:registerBucketDisclosure={getDropTargetKey(group.id)}
		class="group border-t border-zinc-800 first:border-t-0"
	>
		<summary
			ondragover={(event) => handleBucketDragOver(event, group.id)}
			ondrop={(event) => handleBucketDrop(event, group.id)}
			class={`flex cursor-pointer list-none items-center justify-between gap-3 bg-zinc-800/70 px-4 py-1 transition hover:bg-zinc-800 focus:outline-none focus:ring-4 focus:ring-emerald-400/20 [&::-webkit-details-marker]:hidden ${isGroupEditMode ? 'ring-inset ring-emerald-400/20' : ''} ${isActiveDropTarget(group.id) ? 'bg-emerald-950/60 ring-2 ring-emerald-400/50' : ''}`}
		>
			<div class="min-w-0">
				<p class="truncate text-md font-semibold text-white">{group.name}</p>
				{#if groupTotals.length > 0}
					<div class="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs font-medium text-zinc-400">
						{#each groupTotals as total, index (total.key)}
							<span class="inline-flex items-baseline whitespace-nowrap">
								{formatCurrencyTotal(total)}
								{#if index < groupTotals.length - 1}
									<span class="ml-3 text-zinc-500">·</span>
								{/if}
							</span>
						{/each}
					</div>
				{/if}
				{#if group.path !== group.name}
					<p class="truncate text-xs text-zinc-500">{group.path}</p>
				{/if}
			</div>

			<div class="flex shrink-0 items-center gap-2">
				{#if isGroupEditMode}
					<span class="text-xs font-medium text-emerald-200">Drop here</span>
				{/if}
				<span
					class="grid h-7 w-7 place-items-center rounded-md border border-zinc-700 text-sm text-zinc-400 transition group-open:rotate-90"
				>
					<ChevronRight class="h-4 w-4" aria-hidden="true" />
				</span>
			</div>
		</summary>

		<div class="border-t border-zinc-800 bg-zinc-950/20">
			{#if group.buckets.length === 0 && group.children.length === 0}
				<p class="px-4 py-4 text-sm text-zinc-500">No buckets in this group.</p>
			{:else}
				{#if group.buckets.length > 0}
					<ul class="divide-y divide-zinc-800/80">
						{#each group.buckets as bucket (bucket.id)}
							{@render bucketRow(bucket)}
						{/each}
					</ul>
				{/if}

				{#if group.children.length > 0}
					<div class="border-t border-zinc-800 bg-zinc-950/20 pl-3 sm:pl-4">
						{#each group.children as childGroup (childGroup.id)}
							{@render bucketGroupSection(childGroup)}
						{/each}
					</div>
				{/if}
			{/if}
		</div>
	</details>
{/snippet}

<main class="min-h-screen bg-zinc-950 text-zinc-100">
	<form
		bind:this={bucketMoveForm}
		{...setBucketGroup.enhance(async (bucketGroupForm) => {
			clearBucketMessage()

			if (await bucketGroupForm.submit()) {
				draggedBucketId = null
				activeDropTargetKey = null
				return
			}

			bucketMoveErrorBucketId = Number(pendingBucketMove.bucketId)
			bucketMoveError = setBucketGroup.fields.allIssues()?.[0]?.message ?? 'Could not move bucket.'
		})}
		class="hidden"
		aria-hidden="true"
	>
		<input type="hidden" name="bucketId" value={pendingBucketMove.bucketId} />
		<input type="hidden" name="groupId" value={pendingBucketMove.groupId} />
	</form>

	<section class="mx-auto grid w-full max-w-6xl gap-6 px-5 py-8 md:grid-cols-[20rem_1fr] md:px-8">
		<div class="md:col-span-2">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div>
					<p class="text-sm font-medium text-emerald-300">Budget</p>
					<h1 class="mt-1 text-3xl font-semibold tracking-normal text-white">Buckets</h1>
				</div>

				<nav class="flex flex-wrap items-center gap-2">
					<a
						href="/spending"
						class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
					>
						Spending
					</a>

					<a
						href="/incomes"
						class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
					>
						Incomes
					</a>

					<a
						href="/swaps"
						class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
					>
						Swaps
					</a>

					<a
						href="/tags"
						class="rounded-md border border-zinc-700 px-2.5 py-1.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
					>
						Tags
					</a>

					<a
						href="/settings"
						aria-label="Settings"
						title="Settings"
						class="grid h-8 w-8 place-items-center rounded-md border border-zinc-700 text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
					>
						<Cog class="h-5 w-5" aria-hidden="true" />
					</a>

					<button
						type="button"
						aria-label="Sign out"
						title="Sign out"
						onclick={signOut}
						class="grid h-8 w-8 place-items-center rounded-md border border-zinc-700 text-zinc-200 transition hover:border-zinc-500 hover:text-white focus:outline-none focus:ring-4 focus:ring-emerald-400/30"
					>
						<LogOut class="h-5 w-5" aria-hidden="true" />
					</button>
				</nav>
			</div>
		</div>

		<aside class="grid h-fit gap-5">
			<form
				{...createBucket.enhance(async (bucketForm) => {
					clearCreateBucketMessage()

					const submitOk = await bucketForm.submit()

					if (submitOk && bucketForm.result?.success) {
						await tick()
						bucketForm.element.reset()
						createBucketMessage = 'Bucket saved.'
					}
				})}
				oninput={clearCreateBucketMessage}
				class="h-fit rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
			>
				<h2 class="text-base font-semibold text-white">New bucket</h2>

				{#if createBucket.fields.allIssues()?.[0]}
					<p
						class="mt-4 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100"
					>
						{createBucket.fields.allIssues()?.[0]?.message}
					</p>
				{:else if createBucketMessage}
					<p
						class="mt-4 rounded-md border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-100"
					>
						{createBucketMessage}
					</p>
				{/if}

				<label class="mt-4 grid gap-2 text-sm font-medium text-zinc-200">
					Name
					<input
						name="name"
						class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
						placeholder="Card, cash, Binance"
					/>
				</label>

				<label class="mt-4 grid gap-2 text-sm font-medium text-zinc-200">
					Type
					<select
						name="kind"
						class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					>
						<option value="card">Card</option>
						<option value="cash">Cash</option>
						<option value="bank">Bank</option>
						<option value="crypto_wallet">Crypto wallet</option>
						<option value="exchange">Exchange</option>
						<option value="savings">Savings</option>
						<option value="other">Other</option>
					</select>
				</label>

				<label class="mt-4 grid gap-2 text-sm font-medium text-zinc-200">
					Group
					<select
						name="groupId"
						class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					>
						<option value="">No group</option>
						{#each bucketGroupOptions as group}
							<option value={group.id}>{group.label}</option>
						{/each}
					</select>
				</label>

				<div class="mt-4 grid gap-3">
					<p class="text-sm font-medium text-zinc-200">Tags</p>

					{#if bucketTags.length > 0}
						<div class="flex flex-wrap gap-2">
							{#each bucketTags as tag}
								<label class="cursor-pointer">
									<input type="checkbox" name="tagId[]" value={tag.id} class="peer sr-only" />
									<span
										class="block rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-sm font-medium text-zinc-300 transition hover:border-emerald-500 hover:text-emerald-200 peer-focus-visible:outline-none peer-focus-visible:ring-4 peer-focus-visible:ring-emerald-400/30 peer-checked:!border-emerald-400 peer-checked:!bg-emerald-400 peer-checked:!text-zinc-950 peer-checked:hover:!bg-emerald-300"
									>
										{tag.name}
									</span>
								</label>
							{/each}
						</div>
					{/if}

					<label class="grid gap-2 text-sm font-medium text-zinc-200">
						New tags
						<input
							name="newTagNames"
							class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
						/>
					</label>
				</div>

				<label class="mt-4 grid gap-2 text-sm font-medium text-zinc-200">
					Owner
					<select
						name="ownerId"
						class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
					>
						<option value="shared" selected={data.currentUserId === null}>Shared</option>
						{#each users as user}
							<option value={user.id} selected={user.id === data.currentUserId}>{user.name}</option>
						{/each}
					</select>
				</label>

				<div class="mt-4 grid gap-3">
					<p class="text-sm font-medium text-zinc-200">Balance</p>

					<div class="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-3">
						<label class="grid min-w-0 gap-2 text-sm font-medium text-zinc-200">
							Initial balance
							<input
								name="initialBalance[]"
								type="text"
								inputmode="decimal"
								value="0"
								class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
							/>
						</label>

						<label class="grid min-w-0 gap-2 text-sm font-medium text-zinc-200">
							Asset
							<input
								name="assetCode[]"
								required
								value="USD"
								class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
							/>
						</label>
					</div>
				</div>

				<button
					type="submit"
					aria-label={createBucket.pending ? 'Saving bucket' : 'Add bucket'}
					disabled={!!createBucket.pending}
					class="mt-5 w-full rounded-md border border-emerald-700 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30 disabled:cursor-not-allowed disabled:opacity-70"
				>
					{createBucket.pending ? 'Saving' : 'Add bucket'}
				</button>
			</form>

			<section
				class="rounded-lg border border-zinc-800 bg-zinc-900/80 p-5 shadow-xl shadow-black/20"
			>
				<div class="flex items-center justify-between gap-3">
					<h2 class="text-base font-semibold text-white">Bucket groups</h2>
					<span class="text-sm text-zinc-400">{formatInteger(bucketGroups.length)}</span>
				</div>

				{#if createBucketGroup.fields.allIssues()?.[0]}
					<p
						class="mt-4 rounded-md border border-red-500/40 bg-red-950/50 px-3 py-2 text-sm text-red-100"
					>
						{createBucketGroup.fields.allIssues()?.[0]?.message}
					</p>
				{:else if createBucketGroupMessage}
					<p
						class="mt-4 rounded-md border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-100"
					>
						{createBucketGroupMessage}
					</p>
				{/if}

				<form
					{...createBucketGroup.enhance(async (bucketGroupForm) => {
						clearCreateBucketGroupMessage()

						if ((await bucketGroupForm.submit()) && bucketGroupForm.result?.success) {
							bucketGroupForm.element.reset()
							createBucketGroupMessage = 'Group saved.'
						}
					})}
					oninput={clearCreateBucketGroupMessage}
					class="mt-4 grid gap-4"
				>
					<label class="grid gap-2 text-sm font-medium text-zinc-200">
						Name
						<input
							name="name"
							required
							class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
							placeholder="Bank, cards"
						/>
					</label>

					<label class="grid gap-2 text-sm font-medium text-zinc-200">
						Parent
						<select
							name="parentGroupId"
							class="w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-white outline-none ring-emerald-400/40 transition focus:border-emerald-400 focus:ring-4"
						>
							<option value="">Root group</option>
							{#each bucketGroupOptions as group}
								<option value={group.id}>{group.label}</option>
							{/each}
						</select>
					</label>

					<button
						type="submit"
						aria-label={createBucketGroup.pending ? 'Saving group' : 'Add group'}
						disabled={!!createBucketGroup.pending}
						class="w-full rounded-md border border-emerald-700 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30 disabled:cursor-not-allowed disabled:opacity-70"
					>
						{createBucketGroup.pending ? 'Saving' : 'Add group'}
					</button>
				</form>

				{#if bucketGroupOptions.length === 0}
					<p
						class="mt-5 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm text-zinc-500"
					>
						No groups yet.
					</p>
				{:else}
					<ul class="mt-5 divide-y divide-zinc-800 border-t border-zinc-800">
						{#each bucketGroupOptions as group}
							<li class="flex items-center justify-between gap-3 py-2.5">
								<div class="min-w-0" style={`padding-left: ${group.depth * 0.75}rem`}>
									<p class="truncate text-sm font-medium text-zinc-100">{group.name}</p>
									<p class="truncate text-xs text-zinc-500">{group.path}</p>
								</div>
								<span
									class="shrink-0 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs font-medium text-zinc-300"
								>
									{formatInteger(group.totalBucketCount)}
								</span>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		</aside>

		<section class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900">
			<div class="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-2">
				<div class="ml-auto flex items-center gap-2">
					<button
						type="button"
						aria-label={bucketDisclosureToggleLabel}
						title={bucketDisclosureToggleLabel}
						onclick={toggleBucketDisclosures}
						disabled={bucketDisclosureCount === 0}
						class="grid h-8 w-8 place-items-center rounded-md border border-zinc-700 text-zinc-100 transition hover:border-emerald-400 hover:text-emerald-200 focus:outline-none focus:ring-4 focus:ring-emerald-400/30 disabled:cursor-not-allowed disabled:border-zinc-800 disabled:text-zinc-600"
					>
						{#if hasOpenBucketDisclosures}
							<ChevronsUp class="h-4 w-4" aria-hidden="true" />
						{:else}
							<ChevronsDown class="h-4 w-4" aria-hidden="true" />
						{/if}
					</button>

					<button
						type="button"
						aria-label={isGroupEditMode ? 'Done editing groups' : 'Edit groups'}
						onclick={toggleGroupEditMode}
						class={`grid h-8 w-8 place-items-center rounded-md border text-sm font-semibold transition focus:outline-none focus:ring-4 focus:ring-emerald-400/30 ${isGroupEditMode ? 'border-emerald-400 bg-emerald-400 text-zinc-950 hover:bg-emerald-300' : 'border-zinc-700 text-zinc-100 hover:border-emerald-400 hover:text-emerald-200'}`}
					>
						{#if isGroupEditMode}
							<Check class="h-4 w-4" aria-hidden="true" />
						{:else}
							<Grip class="h-4 w-4" aria-hidden="true" />
						{/if}
					</button>
				</div>
			</div>

			<section class="border-b border-zinc-800 bg-zinc-950/30 px-4 py-3">
				<div class="grid gap-4">
					<div class="grid gap-2">
						<p class="text-sm font-medium text-zinc-200">Filter by tag</p>

						{#if bucketTags.length > 0}
							<div class="flex flex-wrap gap-2">
								{#each bucketTags as tag}
									{@const isActiveTagFilter = activeFilterTags.includes(tag.id)}
									<button
										type="button"
										onclick={() => toggleTagFilter(tag.id)}
										aria-pressed={isActiveTagFilter}
										class={`rounded-md border px-2.5 py-1 text-sm font-medium transition focus:outline-none focus:ring-4 focus:ring-emerald-400/30 ${isActiveTagFilter ? 'border-emerald-400 bg-emerald-400 text-zinc-950 hover:bg-emerald-300' : 'border-zinc-700 text-zinc-100 hover:border-emerald-400 hover:text-emerald-200'}`}
									>
										{tag.name}
									</button>
								{/each}
							</div>
						{:else}
							<p class="text-sm text-zinc-500">No tags available.</p>
						{/if}
					</div>

					<div class="grid gap-2">
						<p class="text-sm font-medium text-zinc-200">Filter by currency</p>

						{#if bucketCurrencyOptions.length > 0}
							<div class="flex flex-wrap gap-2">
								{#each bucketCurrencyOptions as currency}
									{@const isActiveCurrencyFilter = activeFilterCurrencies.includes(currency.key)}
									<button
										type="button"
										onclick={() => toggleCurrencyFilter(currency.key)}
										aria-pressed={isActiveCurrencyFilter}
										class={`rounded-md border px-2.5 py-1 text-sm font-medium transition focus:outline-none focus:ring-4 focus:ring-emerald-400/30 ${isActiveCurrencyFilter ? 'border-emerald-400 bg-emerald-400 text-zinc-950 hover:bg-emerald-300' : 'border-zinc-700 text-zinc-100 hover:border-emerald-400 hover:text-emerald-200'}`}
									>
										{currency.label}
									</button>
								{/each}
							</div>
						{:else}
							<p class="text-sm text-zinc-500">No currencies available.</p>
						{/if}
					</div>

					<div class="grid gap-2">
						<p class="text-sm font-medium text-zinc-200">Filter by owner</p>

						{#if users.length > 0}
							<div class="flex flex-wrap gap-2">
								{#each users as user}
									{@const isActiveOwnerFilter = activeFilterOwnerId === user.id}
									<button
										type="button"
										onclick={() => toggleOwnerFilter(user.id)}
										aria-pressed={isActiveOwnerFilter}
										class={`rounded-md border px-2.5 py-1 text-sm font-medium transition focus:outline-none focus:ring-4 focus:ring-emerald-400/30 ${isActiveOwnerFilter ? 'border-emerald-400 bg-emerald-400 text-zinc-950 hover:bg-emerald-300' : 'border-zinc-700 text-zinc-100 hover:border-emerald-400 hover:text-emerald-200'}`}
									>
										{user.name}
									</button>
								{/each}
							</div>
						{:else}
							<p class="text-sm text-zinc-500">No users available.</p>
						{/if}
					</div>
				</div>
			</section>

			<section class="border-b border-zinc-800 bg-zinc-950/20 px-4 py-3">
				{#if bucketCurrencyTotals.length === 0}
					<p class="px-2.5 py-1 text-sm text-zinc-500">No balances.</p>
				{:else}
					<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-2.5 py-1 text-base font-medium text-zinc-100 tracking-wider">
						{#each bucketCurrencyTotals as total, index (total.key)}
							<span class="inline-flex items-baseline whitespace-nowrap">
								{formatCurrencyTotal(total)}
								{#if index < bucketCurrencyTotals.length - 1}
									<span class="ml-3 text-zinc-500">·</span>
								{/if}
							</span>
						{/each}
					</div>
				{/if}
			</section>

			{#if bucketMessage}
				<p
					class="border-b border-emerald-500/30 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-100"
				>
					{bucketMessage}
				</p>
			{/if}

			{#if buckets.length === 0}
				<p class="px-4 py-8 text-sm text-zinc-400">No buckets yet.</p>
			{:else if filteredBuckets.length === 0}
				<p class="px-4 py-8 text-sm text-zinc-400">No buckets match the selected filters.</p>
			{:else}
				<div>
					{#each visibleBucketGroupTree.groups as group (group.id)}
						{@render bucketGroupSection(group)}
					{/each}

					{#if visibleBucketGroupTree.ungroupedBuckets.length > 0}
						{@const ungroupedTotals = buildCurrencyTotals(visibleBucketGroupTree.ungroupedBuckets)}
						<details
							open
							use:registerBucketDisclosure={getDropTargetKey(null)}
							class="group border-t border-zinc-800 first:border-t-0"
						>
							<summary
								ondragover={(event) => handleBucketDragOver(event, null)}
								ondrop={(event) => handleBucketDrop(event, null)}
								class={`flex cursor-pointer list-none items-center justify-between gap-3 bg-zinc-800/70 px-4 py-1 transition hover:bg-zinc-800 focus:outline-none focus:ring-4 focus:ring-emerald-400/20 [&::-webkit-details-marker]:hidden ${isActiveDropTarget(null) ? 'bg-emerald-950/60 ring-2 ring-inset ring-emerald-400/50' : ''}`}
							>
								<div class="min-w-0">
									{#if ungroupedTotals.length > 0}
										<div class="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs font-medium text-zinc-400">
											{#each ungroupedTotals as total, index (total.key)}
												<span class="inline-flex items-baseline whitespace-nowrap">
													{formatCurrencyTotal(total)}
													{#if index < ungroupedTotals.length - 1}
														<span class="ml-3 text-zinc-500">·</span>
													{/if}
												</span>
											{/each}
										</div>
									{/if}
								</div>

								<div class="flex shrink-0 items-center gap-2">
									{#if isGroupEditMode}
										<span class="text-xs font-medium text-emerald-200">Drop here</span>
									{/if}
									<span
										class="grid h-7 w-7 place-items-center rounded-md border border-zinc-700 text-sm text-zinc-400 transition group-open:rotate-90"
									>
										&gt;
									</span>
								</div>
							</summary>

							<ul class="divide-y divide-zinc-800/80 border-t border-zinc-800 bg-zinc-950/20">
								{#each visibleBucketGroupTree.ungroupedBuckets as bucket (bucket.id)}
									{@render bucketRow(bucket)}
								{/each}
							</ul>
						</details>
					{/if}
				</div>
			{/if}
		</section>
	</section>
</main>
