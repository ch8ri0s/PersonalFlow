// SPDX-License-Identifier: EUPL-1.2
//
// personalFlowBroker entry point.
//
// Startup order matters: the App Group container is resolved and validated
// *before* anything binds a socket, because a mismatched (non team-prefixed)
// group id fails silently at runtime — the broker would happily listen on a
// container the sandboxed extensions cannot see. Resolving early and logging
// the resolved path turns that silent failure into a startup error.
import BrokerCore
import Darwin
import Foundation

let brokerVersion = BrokerRouter.version

// MARK: - Argument parsing

struct BrokerOptions {
    enum Command {
        case serve
        case register
        case unregister
        case status
        case version
        case help
    }

    var command: Command = .serve
    var groupIdentifier: String?
    var containerRoot: String?
    var socketPathOverride: String?
    var electronSocketPathOverride: String?
<<<<<<< HEAD
    var electronBundleId: String?
=======
>>>>>>> origin/dev
    var verbose = false
}

func parseArguments(_ arguments: [String], environment: [String: String]) -> BrokerOptions {
    var options = BrokerOptions()
    options.groupIdentifier = AppGroupResolver.identifierFromEnvironment(environment)
<<<<<<< HEAD
    options.electronBundleId = environment["PERSONALFLOW_ELECTRON_BUNDLE_ID"]?.trimmingCharacters(in: .whitespaces)
=======
>>>>>>> origin/dev

    var index = 0
    while index < arguments.count {
        let argument = arguments[index]
        func value() -> String? {
            guard index + 1 < arguments.count else { return nil }
            index += 1
            return arguments[index]
        }

        switch argument {
        case "--register": options.command = .register
        case "--unregister": options.command = .unregister
        case "--status": options.command = .status
        case "--version", "-v": options.command = .version
        case "--help", "-h": options.command = .help
        case "--verbose": options.verbose = true
        case "--group-id": options.groupIdentifier = value() ?? options.groupIdentifier
        case "--container-root": options.containerRoot = value()
        case "--socket-path": options.socketPathOverride = value()
        case "--electron-socket-path": options.electronSocketPathOverride = value()
<<<<<<< HEAD
        case "--electron-bundle-id": options.electronBundleId = value() ?? options.electronBundleId
=======
>>>>>>> origin/dev
        default:
            FileHandle.standardError.write(Data("Unknown argument: \(argument)\n".utf8))
        }
        index += 1
    }
    return options
}

let usage = """
personalFlowBroker \(brokerVersion)

USAGE:
  personalflowbroker [--group-id <TEAMID.com.personalflow.crm.group>] [options]

COMMANDS:
  (default)              Run the JSON-RPC socket listener
  --register             Register the broker as a launchd agent (SMAppService)
  --unregister           Remove the launchd agent registration
  --status               Print launchd registration status
  --version              Print the broker version
  --help                 Print this message

OPTIONS:
  --group-id <id>              Team-prefixed App Group id (or $\(AppGroupResolver.groupIdentifierEnvKey))
<<<<<<< HEAD
  --electron-bundle-id <id>    Electron app bundle id (or $PERSONALFLOW_ELECTRON_BUNDLE_ID)
=======
>>>>>>> origin/dev
  --container-root <path>      Override the Group Containers root (dev only)
  --socket-path <path>         Override the extension-facing socket path (dev only)
  --electron-socket-path <p>   Override the Electron-facing socket path (dev only)
  --verbose                    Debug-level logging
"""

let options = parseArguments(Array(CommandLine.arguments.dropFirst()), environment: ProcessInfo.processInfo.environment)
let logger = BrokerLogger.shared
logger.minimumLevel = options.verbose ? .debug : .info

// MARK: - Non-serving commands

switch options.command {
case .help:
    print(usage)
    exit(0)
case .version:
    print(brokerVersion)
    exit(0)
case .status:
    print(LaunchAgentRegistration.status().rawValue)
    exit(0)
case .register:
    do {
        let status = try LaunchAgentRegistration.register()
        logger.info("launchd agent status: \(status.rawValue)")
        print(status.rawValue)
        exit(status.isActive || status == .requiresApproval ? 0 : 1)
    } catch {
        logger.error("\(error)")
        exit(1)
    }
case .unregister:
    do {
        let status = try LaunchAgentRegistration.unregister()
        logger.info("launchd agent status: \(status.rawValue)")
        print(status.rawValue)
        exit(0)
    } catch {
        logger.error("\(error)")
        exit(1)
    }
case .serve:
    break
}

// MARK: - App Group validation (fatal on failure)

guard let groupIdentifier = options.groupIdentifier else {
    logger.error(
        """
        No App Group id supplied. Pass --group-id TEAMID.\(AppGroupResolver.baseGroupIdentifier) \
        or set $\(AppGroupResolver.groupIdentifierEnvKey) / $\(AppGroupResolver.teamIdentifierEnvKey). \
        The team prefix is mandatory: without it the broker and the sandboxed \
        extensions resolve different containers and the socket never appears.
        """
    )
    exit(1)
}

let configuration: AppGroupConfiguration
do {
    configuration = try AppGroupResolver.resolve(
        identifier: groupIdentifier,
        containerRoot: options.containerRoot
    )
} catch {
    logger.error("\(error)")
    exit(1)
}

let socketPath = options.socketPathOverride ?? configuration.socketPath
let electronSocketPath = options.electronSocketPathOverride ?? configuration.electronSocketPath
<<<<<<< HEAD
let electronBundleId = options.electronBundleId ?? "com.personalflow.crm"
=======
>>>>>>> origin/dev

logger.info("personalFlowBroker \(brokerVersion) starting")
logger.info("App Group:        \(configuration.identifier)")
logger.info("Team ID:          \(configuration.teamIdentifier)")
logger.info("Container:        \(configuration.containerPath)")
logger.info("Extension socket: \(socketPath)")
logger.info("Electron socket:  \(electronSocketPath)")
<<<<<<< HEAD
logger.info("Electron bundle:  \(electronBundleId)")
=======
>>>>>>> origin/dev

// MARK: - Wiring

// A dead peer must not take the broker down: extensions disconnect mid-write
// all the time (Share Sheet dismissed, intent cancelled).
signal(SIGPIPE, SIG_IGN)

let intentQueue = IntentQueue()
let transport = UnixSocketElectronTransport(socketPath: electronSocketPath, logger: logger)
let bridge = ElectronBridge(
    transport: transport,
    queue: intentQueue,
<<<<<<< HEAD
    wakeup: OpenApplicationWakeup(bundleIdentifier: electronBundleId, logger: logger),
=======
    wakeup: OpenApplicationWakeup(logger: logger),
>>>>>>> origin/dev
    logger: logger
)
let router = BrokerRouter(bridge: bridge, version: brokerVersion, logger: logger)
let server = SocketServer(socketPath: socketPath, router: router, logger: logger)

do {
    try server.start()
} catch {
    logger.error("Failed to start socket listener: \(error)")
    exit(1)
}

// Queued intents also drain on a timer, so an Electron that comes back while
// no new intent arrives still gets the backlog.
let drainTimer = DispatchSource.makeTimerSource(
    queue: DispatchQueue(label: "com.personalflow.broker.drain")
)
drainTimer.schedule(deadline: .now() + 15, repeating: 15)
drainTimer.setEventHandler {
    bridge.drainIfElectronAvailable()
}
drainTimer.resume()

// MARK: - Shutdown

func installShutdownHandler(for signalNumber: Int32) -> DispatchSourceSignal {
    signal(signalNumber, SIG_IGN)
    let source = DispatchSource.makeSignalSource(signal: signalNumber, queue: .main)
    source.setEventHandler {
        logger.info("Received signal \(signalNumber); shutting down")
        drainTimer.cancel()
        server.stop()
        exit(0)
    }
    source.resume()
    return source
}

let signalSources = [installShutdownHandler(for: SIGTERM), installShutdownHandler(for: SIGINT)]
_ = signalSources

dispatchMain()
