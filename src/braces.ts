import { Component, Entity, Id, Iter, pair, Pair, Wildcard, world, World } from "@rbxts/jecs";
import { RunService } from "@rbxts/services";

export class Braces {
	private world: World = world();

	constructor() {}

	public queryPair<T>(relation: Entity<T>) {
		const states: { entity: Entity; target: Entity; state: T }[] = [];
		for (const [entity] of this.world.query(pair(relation, Wildcard))) {
			let i = 0;
			while (true) {
				const target = this.world.target(entity, relation, i);
				if (target === undefined) break;
				const state = this.world.get(entity, pair(relation, target));
				states.push({ entity, target, state: state as T });
				i++;
			}
		}
		let i = 0;
		return function () {
			if (i === states.size()) return;
			const container = states[i];
			i++;
			return $tuple(container.entity, container.target, container.state);
		};
	}

	public trackComponent<T extends defined>(
		component: Entity<T>,
		listener: (entity: Entity, state: T | undefined, prevState: T | undefined) => void,
	) {
		const cache: Map<string, T> = new Map();
		const query = this.world.query(component).cached();
		const connection = RunService.Heartbeat.Connect(() => {
			for (const [entity, state] of query) {
				const entityStr = tostring(entity);
				const prevState = cache.get(entityStr);
				if (state === prevState) continue;
				cache.set(entityStr, state);
				listener(entity, state, prevState);
			}
			cache.forEach((prevState, entityStr) => {
				const entity = tonumber(entityStr) as Entity;
				if (this.world.contains(entity) && this.world.has(entity, component)) return;
				listener(entity, undefined, prevState);
				cache.delete(entityStr);
			});
		});
		return () => {
			connection.Disconnect();
			cache.clear();
		};
	}

	public trackPairComponent<T extends defined>(
		relationComponent: Entity<T>,
		listener: (entity: Entity, target: Entity, state: T | undefined, prevState: T | undefined) => void,
	) {
		const cache: Map<string, Map<string, T>> = new Map();
		const query = this.world.query(pair(relationComponent, Wildcard)).cached();
		const connection = RunService.Heartbeat.Connect(() => {
			for (const [entity] of query) {
				const entityStr = tostring(entity);
				let subcache = cache.get(entityStr);
				if (subcache === undefined) {
					subcache = new Map();
					cache.set(entityStr, subcache);
				}
				let i = 0;
				while (true) {
					const target = this.world.target(entity, relationComponent, i);
					if (target === undefined) break;
					const targetStr = tostring(target);
					const prevState = subcache.get(targetStr);
					const state = this.world.get(entity, pair(relationComponent, target)) as T;
					if (prevState !== state) {
						subcache.set(targetStr, state);
						listener(entity, target, state, prevState);
					}
					i++;
				}
			}
			cache.forEach((subcache, entityStr) => {
				const entity = tonumber(entityStr) as Entity;
				subcache.forEach((prevState, targetStr) => {
					const target = tonumber(targetStr) as Entity;
					if (this.world.contains(entity) && this.world.has(entity, pair(relationComponent, target))) return;
					listener(entity, target, undefined, prevState);
					subcache.delete(targetStr);
				});
				if (!this.world.contains(entity)) {
					cache.delete(entityStr);
				}
			});
		});
		return () => {
			connection.Disconnect();
			cache.clear();
		};
	}

	public trackTag(component: Entity<undefined>, listener: (entity: Entity, existence: boolean) => void) {
		const cache: Set<string> = new Set();
		const query = this.world.query(component).cached();
		const connection = RunService.Heartbeat.Connect(() => {
			for (const [entity] of query) {
				const entityStr = tostring(entity);
				if (cache.has(entityStr)) continue;
				cache.add(entityStr);
				listener(entity, true);
			}
			cache.forEach((entityStr) => {
				const entity = tonumber(entityStr) as Entity;
				if (this.world.contains(entity) && this.world.has(entity, component)) return;
				listener(entity, false);
				cache.delete(entityStr);
			});
		});
		return () => {
			connection.Disconnect();
			cache.clear();
		};
	}

	public trackPairTag(
		relationComponent: Entity<undefined>,
		listener: (entity: Entity, target: Entity, existence: boolean) => void,
	) {
		const cache: Map<string, Set<string>> = new Map();
		const query = this.world.query(pair(relationComponent, Wildcard)).cached();
		const connection = RunService.Heartbeat.Connect(() => {
			for (const [entity] of query) {
				const entityStr = tostring(entity);
				let subcache = cache.get(entityStr);
				if (subcache === undefined) {
					subcache = new Set();
					cache.set(entityStr, subcache);
				}
				let i = 0;
				while (true) {
					const target = this.world.target(entity, relationComponent, i);
					if (target === undefined) break;
					const targetStr = tostring(target);
					if (!subcache.has(targetStr)) {
						subcache.add(targetStr);
						listener(entity, target, true);
					}
					i++;
				}
			}
			cache.forEach((subcache, entityStr) => {
				const entity = tonumber(entityStr) as Entity;
				subcache.forEach((targetStr) => {
					const target = tonumber(targetStr) as Entity;
					if (this.world.contains(entity) && this.world.has(entity, pair(relationComponent, target))) return;
					listener(entity, target, false);
					subcache.delete(targetStr);
				});
				if (!this.world.contains(entity)) {
					cache.delete(entityStr);
				}
			});
		});
		return () => {
			connection.Disconnect();
			cache.clear();
		};
	}

	// then network
	// decide what to do with identity creation and deletion, I know what I should do, everything is just in the prediction validator to determine wherther it is allowed or not
	// but the hard part is not the network sending, but to know which entity is which

	public defineComponent<T extends defined>({
		component,
		replicated,
		predictionValidator,
		factory,
	}: {
		component: Entity<T>;
		replicated: boolean;
		predictionValidator: ((entity: Entity, state: T | undefined) => boolean) | false;
		factory: (set: (entity: Entity, state: T) => void, remove: (entity: Entity) => void) => void;
	}): void {
		factory(
			(entity, state) => {
				this.world.set(entity, component, state);
			},
			(entity) => {
				this.world.remove(entity, component);
			},
		);
	}

	public definePairComponent<T>({
		relationComponent,
		replicated,
		predictionValidator,
		factory,
	}: {
		relationComponent: Entity<T>;
		replicated: boolean;
		predictionValidator: ((entity: Entity, target: Entity, state: T | undefined) => boolean) | false;
		factory: (
			set: (entity: Entity, target: Entity, state: T) => void,
			remove: (entity: Entity, target: Entity) => void,
		) => void;
	}): void {
		factory(
			(entity, target, state) => {
				this.world.set(entity, pair(relationComponent, target) as unknown as Entity, state);
			},
			(entity, target) => {
				this.world.remove(entity, pair(relationComponent, target) as unknown as Entity);
			},
		);
	}

	public defineTag({
		tag,
		replicated,
		predictionValidator,
		factory,
	}: {
		tag: Entity<undefined>;
		replicated: boolean;
		predictionValidator: ((entity: Entity, state: boolean) => boolean) | false;
		factory: (add: (entity: Entity) => void, remove: (entity: Entity) => void) => void;
	}): void {
		factory(
			(entity) => {
				this.world.add(entity, tag as Id);
			},
			(entity) => {
				this.world.remove(entity, tag as Id);
			},
		);
	}

	public definePairTag({
		relationTag,
		replicated,
		predictionValidator,
		factory,
	}: {
		relationTag: Entity<undefined>;
		replicated: boolean;
		predictionValidator: ((entity: Entity, target: Entity, state: boolean) => boolean) | false;
		factory: (
			add: (entity: Entity, target: Entity) => void,
			remove: (entity: Entity, target: Entity) => void,
		) => void;
	}): void {
		factory(
			(entity, target) => {
				this.world.add(entity, pair(relationTag, target) as unknown as Entity);
			},
			(entity, target) => {
				this.world.remove(entity, pair(relationTag, target) as unknown as Entity);
			},
		);
	}

	public defineIdentity<T extends defined>({
		identityCompoent,
		replicated,
		predictionValidator,
		factory,
	}: {
		identityCompoent: Entity<T>;
		replicated: boolean;
		predictionValidator: ((entity: Entity, state: boolean) => boolean) | false;
		// ideally client should be able to spawn and depawn whether self initiated, server initiated or other client initiated and will update other clients accordingly
		// meaning replication should also be done correctly
		factory: (spawn: (state: T) => Entity, despawn: (entity: Entity) => void) => void;
	}) {
		factory(
			(state) => {
				const entity = this.world.entity();
				this.world.set(entity, identityCompoent, state);
				return entity;
			},
			(entity) => {
				if (!this.world.has(entity, identityCompoent)) return;
				this.world.delete(entity);
			},
		);
	}

	// and the getter functions of jecs world
	// and the client server communicators
	// and a component tracker

	public worldQuery<T extends Id[]>(...components: T) {
		return this.world.query(...components);
	}

	public worldHas(entity: Entity, ...components: Id[]) {
		return this.world.has(entity, ...components);
	}

	public worldGet<T extends [Id] | [Id, Id] | [Id, Id, Id] | [Id, Id, Id, Id]>(entity: Entity, ...components: T) {
		return this.world.get(entity, ...components);
	}

	public worldContains(entity: Entity): boolean {
		return this.world.contains(entity);
	}

	public worldTarget(entity: Entity, relation: Entity): boolean {
		return this.world.target();
	}
}
