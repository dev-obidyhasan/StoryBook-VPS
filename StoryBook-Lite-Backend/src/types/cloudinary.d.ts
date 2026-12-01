declare module 'cloudinary' {
  export namespace v2 {
    function config(options: Record<string, unknown>): void;
    namespace uploader {
      function upload(
        dataUri: string,
        options: Record<string, unknown>,
      ): Promise<{
        public_id: string;
        secure_url: string;
        url: string;
        bytes: number;
        width: number;
        height: number;
        format: string;
        resource_type: string;
        created_at: string;
      }>;
      function destroy(
        publicId: string,
        options: Record<string, unknown>,
      ): Promise<{ result: string }>;
    }
    function url(publicId: string, options: Record<string, unknown>): string;
    namespace api {
      function resource(
        publicId: string,
        options: Record<string, unknown>,
      ): Promise<{
        public_id: string;
        secure_url: string;
        bytes: number;
        width: number;
        height: number;
        format: string;
        resource_type: string;
      }>;
    }
  }
}
