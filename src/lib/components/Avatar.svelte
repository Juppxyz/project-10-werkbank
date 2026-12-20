<script>
	let { user, size = 34 } = $props();
</script>

{#if user?.avatar_url}
	<img class="avatar" src={user.avatar_url} alt={user.name} title={user.name} style="width:{size}px;height:{size}px" />
{:else}
	<span class="avatar" title={user?.name} style="width:{size}px;height:{size}px;font-size:{size * 0.45}px;background:{user?.color ?? '#ccc'}">
		{(user?.name ?? '?').slice(0, 1).toUpperCase()}
	</span>
{/if}
