You can build and run the processing app using podman with the following steps. The Dockerfile
copies both `shared/` and `ProcessingApp/`, so the build context must be the repository root. Open a
terminal in the repository root.

1. Build the container image: This command builds an image from `ProcessingApp/Dockerfile` and tags it as ostu-processingapp.
`podman build -f ProcessingApp/Dockerfile -t ostu-processingapp .`

2. Run the container: This command starts a container from the ostu-processingapp image. It maps port 8082 on your machine to port 8080 in the container and runs it in the background. Create `ProcessingApp/.env.docker` first (see `ProcessingApp/.env.example`).
`podman run -d -p 8082:8080 --env-file ProcessingApp/.env.docker --name ostu-processingapp-container ostu-processingapp`

After running these commands, your application should be accessible in your web browser at http://localhost:8082.

To run the whole stack (PostgreSQL, ProcessingApp and UIApp) at once, use `podman compose up --build`
in the repository root instead.

Here are some other useful commands:

To see running containers: `podman ps`
To view the container's logs: `podman logs ostu-processingapp-container`
To stop the container: `podman stop ostu-processingapp-container`
