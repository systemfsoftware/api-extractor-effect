{
  description = "api-extractor-effect dev shell: the formatter, runtime and proof toolchain the check chain shells out to";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/d5cc6833999746cffdfe0598f7bc801a57b887a9";
    # The proof kernel and compiler the workspace bend cores prove and build with.
    bend.url = "github:systemfsoftware/bend/5838603c692e02cd8c368b988394e34bf328cb0e";
    tool-sandbox = {
      url = "github:systemfsoftware/tool-sandbox/d5defc77d1bf20678fb65f045ccf863dea2eab85";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    pnpm-release-management = {
      url = "github:systemfsoftware/pnpm-release-management/337efd9d3cb73dc23d70808727a78c5c4fd865e2";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = { nixpkgs, bend, tool-sandbox, pnpm-release-management, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" ];
      forEachSystem = fn: nixpkgs.lib.genAttrs systems (system: fn nixpkgs.legacyPackages.${system});
    in
    {
      devShells = forEachSystem (pkgs:
        let
          system = pkgs.stdenv.hostPlatform.system;
          fallow = pkgs.callPackage ./fallow.nix {
            wrapSandboxed = tool-sandbox.lib.wrapSandboxed pkgs;
          };
        in
        {
          default = pkgs.mkShell {
            packages = [
              bend.packages.${system}.default
              fallow
              pkgs.nodejs_26
              pkgs.pnpm_12
              pnpm-release-management.packages.${system}.release-tools
              pnpm-release-management.packages.${system}.sandbox
            ];
          };
        });
    };
}
