{
  description = "api-extractor-effect: its workspace packages, the tools its CI and release workflows call, and the offline pnpm store of its lockfile";

  nixConfig = {
    extra-substituters = "https://nix.systemfsoftware.com";
    extra-trusted-public-keys = "nix-cache-1:wXA8I4DayNW9q6enUyQA/P/nT38pGSTLt374t3gsn7M=";
  };

  inputs = {
    # Core, for its nixpkgs and the test-timings planner.
    systemfsoftware.url = "github:systemfsoftware/systemfsoftware/bbe4b76d0dc90d5503e405079657bf7f89e9b3f9";
    nixpkgs.follows = "systemfsoftware/nixpkgs";
    # are-the-types-wrong-effect for its `attw` binary.
    are-the-types-wrong-effect.url = "github:systemfsoftware/are-the-types-wrong-effect/2650b6a0c6cd3b2abdb7f429a5a55dd5221588ca";
    # The tarball builder, the consumer store and the release tools.
    pnpm-release-management = {
      url = "github:systemfsoftware/pnpm-release-management/337efd9d3cb73dc23d70808727a78c5c4fd865e2";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    # The proof kernel and compiler the workspace bend cores prove and build with.
    bend.url = "github:systemfsoftware/bend/5838603c692e02cd8c368b988394e34bf328cb0e";
    # The sandbox that wraps the tools the checks shell out to.
    tool-sandbox = {
      url = "github:systemfsoftware/tool-sandbox/d5defc77d1bf20678fb65f045ccf863dea2eab85";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = { self, nixpkgs, systemfsoftware, are-the-types-wrong-effect, pnpm-release-management, bend, tool-sandbox }:
    let
      lib = nixpkgs.lib;
      systems = [ "x86_64-linux" "aarch64-linux" ];
      forEachSystem = fn: lib.genAttrs systems (system: fn nixpkgs.legacyPackages.${system});

      # This workspace's public members as `pnpm pack` tarballs, and the offline
      # store its lockfile installs from.
      workspaceOf = pkgs:
        pnpm-release-management.lib.mkPnpmWorkspacePackages {
          inherit pkgs;
          src = self;
          pname = "api-extractor-effect";
          nativeBuildInputs = [ bend.packages.${pkgs.stdenv.hostPlatform.system}.default ];
        };
    in
    {
      packages = forEachSystem (pkgs:
        let
          system = pkgs.stdenv.hostPlatform.system;
          workspace = workspaceOf pkgs;
          own = {
            # The planner reusable-checks.yml runs in its plan and timings lanes.
            test-timings = systemfsoftware.packages.${system}.test-timings;
            attw = are-the-types-wrong-effect.packages.${system}.attw;
            fallow = pkgs.callPackage ./nix/fallow.nix {
              wrapSandboxed = tool-sandbox.lib.wrapSandboxed pkgs;
            };
          };
          clashes = builtins.attrNames (builtins.intersectAttrs own workspace);
        in
        assert clashes == [ ] || throw "flake.nix: workspace packages ${lib.concatStringsSep ", " clashes} collide with flake packages";
        workspace // own);

      # The offline pnpm store for this lockfile: every registry package, each
      # indexed under the integrity the lockfile records.
      checks = forEachSystem (pkgs: {
        consumer-store = pnpm-release-management.lib.mkPnpmConsumerStore {
          inherit pkgs;
          src = self;
          pname = "api-extractor-effect";
        };
      });

      # The shell the reusable release and changeset-check workflows run their
      # tools in. pnpm_12 is the pnpm `packageManager` pins; the sandbox installs
      # from SANDBOX_PNPM_STORE.
      devShells = forEachSystem (pkgs:
        let
          system = pkgs.stdenv.hostPlatform.system;
        in
        {
          default = pkgs.mkShell {
            packages = [
              pkgs.nodejs_26
              pkgs.pnpm_12
              bend.packages.${system}.default
              self.packages.${system}.fallow
              # version-management and github-release-management, which the
              # reusable release workflow runs through `nix develop --command`
              pnpm-release-management.packages.${system}.release-tools
              # `pnpm run bootstrap` and the changeset check run inside it
              pnpm-release-management.packages.${system}.sandbox
            ];
            SANDBOX_PNPM_STORE = self.packages.${system}.pnpm-store;
          };
        });
    };
}
