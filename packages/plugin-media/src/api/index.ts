export * from "./plugin";
export { mediaSchema } from "../db";
export { MEDIA_LIFECYCLE_HOOK_MIGRATIONS } from "./lifecycle-migrations";

export {
	listAssets,
	getAssetById,
	listFolders,
	getFolderById,
	getFolderByName,
	type AssetListParams,
	type AssetListResult,
	type FolderListParams,
} from "./getters";

export {
	createAsset,
	updateAsset,
	deleteAsset,
	createFolder,
	deleteFolder,
	type CreateAssetInput,
	type UpdateAssetInput,
	type CreateFolderInput,
} from "./mutations";

export { serializeAsset, serializeFolder } from "./serializers";

export {
	MEDIA_QUERY_KEYS,
	assetListDiscriminator,
	folderListDiscriminator,
	type MediaEndpointPartition,
	type MediaIdentityPartition,
} from "./query-key-defs";

export type {
	StorageAdapter,
	DirectStorageAdapter,
	S3StorageAdapter,
	S3UploadToken,
	VercelBlobStorageAdapter,
	VercelBlobHandlerCallbacks,
	UploadOptions,
} from "./storage-adapter";
