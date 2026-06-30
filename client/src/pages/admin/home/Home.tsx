import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
  Alert,
  AlertDescription,
  AlertIcon,
  AlertTitle,
  Badge,
  Box,
  Button,
  Card,
  CardBody,
  CardHeader,
  Flex,
  Grid,
  GridItem,
  HStack,
  Heading,
  Icon,
  Skeleton,
  SkeletonText,
  Stat,
  StatHelpText,
  StatLabel,
  StatNumber,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
  VStack,
  useColorModeValue,
  useToast,
} from "@chakra-ui/react";
import {
  Activity,
  Archive,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock3,
  Database,
  FileCheck2,
  FileClock,
  FileText,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  UsersRound,
  XCircle,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import useAxios from "@/config/axios";
import type { Certificate } from "@shared-types/Certificate";
import type { House } from "@shared-types/House";

type LifecycleState =
  | "draft"
  | "review"
  | "approval"
  | "issued"
  | "verified"
  | "revoked"
  | "archived";

interface DashboardResponse {
  houses: House[];
  certificates: Certificate[];
  enterprise: {
    summary: {
      tenants: number;
      totalUsers: number;
      certificates: number;
      pendingReviews: number;
      issuedCertificates: number;
      verificationRate: number;
      revocationRate: number;
      activeNotifications: number;
      events: number;
      feedback: number;
      storageBytes: number;
    };
    userCounts: {
      admins: number;
      faculty: number;
      students: number;
    };
    lifecycleCounts: Record<LifecycleState, number>;
    statusCounts: {
      approved: number;
      pending: number;
      rejected: number;
    };
    monthly: Array<{
      key: string;
      month: string;
      issued: number;
      submitted: number;
      verified: number;
    }>;
    storage: {
      totalBytes: number;
      objectCount: number;
      byPurpose: Array<{ purpose: string; bytes: number }>;
    };
    recentActivity: Array<{
      id: string;
      title: string;
      actor: string;
      organization: string;
      lifecycleState: LifecycleState;
      status: string;
      occurredAt: string;
    }>;
  };
}

const lifecycleLabels: Record<LifecycleState, string> = {
  draft: "Draft",
  review: "Review",
  approval: "Approval",
  issued: "Issued",
  verified: "Verified",
  revoked: "Revoked",
  archived: "Archived",
};

const lifecycleColors: Record<LifecycleState, string> = {
  draft: "gray",
  review: "yellow",
  approval: "orange",
  issued: "blue",
  verified: "green",
  revoked: "red",
  archived: "purple",
};

const lifecycleIcons: Record<LifecycleState, typeof FileText> = {
  draft: FileText,
  review: FileClock,
  approval: Clock3,
  issued: FileCheck2,
  verified: ShieldCheck,
  revoked: XCircle,
  archived: Archive,
};

const formatNumber = (value: number) =>
  new Intl.NumberFormat("en", { notation: value >= 10000 ? "compact" : "standard" }).format(value);

const formatBytes = (bytes: number) => {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** exponent).toFixed(exponent === 0 ? 0 : 1)} ${units[exponent]}`;
};

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("en", {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));

function MetricCard({
  icon,
  label,
  value,
  help,
}: {
  icon: typeof FileText;
  label: string;
  value: string;
  help: string;
}) {
  const cardBg = useColorModeValue("white", "gray.900");
  const borderColor = useColorModeValue("gray.200", "gray.700");
  const subtleBg = useColorModeValue("blue.50", "blue.900");

  return (
    <Card bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="lg">
      <CardBody>
        <Stat>
          <Flex align="center" justify="space-between" gap={4}>
            <Box>
              <StatLabel color="gray.500">{label}</StatLabel>
              <StatNumber fontSize="2xl">{value}</StatNumber>
              <StatHelpText mb={0}>{help}</StatHelpText>
            </Box>
            <Box p={3} borderRadius="lg" bg={subtleBg} color="blue.500">
              <Icon as={icon} boxSize={5} />
            </Box>
          </Flex>
        </Stat>
      </CardBody>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <Box p={{ base: 4, md: 8 }}>
      <VStack align="stretch" spacing={6}>
        <Skeleton height="44px" width="360px" />
        <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)", xl: "repeat(4, 1fr)" }} gap={4}>
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} height="132px" borderRadius="lg" />
          ))}
        </Grid>
        <Grid templateColumns={{ base: "1fr", xl: "1.45fr .8fr" }} gap={4}>
          <Skeleton height="360px" borderRadius="lg" />
          <Skeleton height="360px" borderRadius="lg" />
        </Grid>
        <SkeletonText noOfLines={8} spacing={4} />
      </VStack>
    </Box>
  );
}

export default function AdminHome() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const axios = useAxios();
  const navigate = useNavigate();
  const toast = useToast();

  const pageBg = useColorModeValue("gray.50", "gray.950");
  const cardBg = useColorModeValue("white", "gray.900");
  const borderColor = useColorModeValue("gray.200", "gray.700");
  const muted = useColorModeValue("gray.600", "gray.400");
  const gridStroke = useColorModeValue("#e2e8f0", "#2d3748");
  const rowHoverBg = useColorModeValue("gray.50", "gray.800");

  const fetchDashboard = useCallback(
    async (refresh = false) => {
      refresh ? setRefreshing(true) : setLoading(true);
      try {
        const response = await axios.get("/dashboard/admin");
        setData(response.data.data);
        setError("");
        if (refresh) {
          toast({
            title: "Dashboard refreshed",
            status: "success",
            duration: 1800,
            isClosable: true,
          });
        }
      } catch (err: any) {
        const message = err.response?.data?.message || "Could not load dashboard data";
        setError(message);
        toast({
          title: "Dashboard unavailable",
          description: message,
          status: "error",
          duration: 5000,
          isClosable: true,
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [axios, toast]
  );

  useEffect(() => {
    fetchDashboard();
  }, []);

  const lifecycleData = useMemo(() => {
    if (!data) return [];
    return Object.entries(data.enterprise.lifecycleCounts).map(([state, count]) => ({
      state: lifecycleLabels[state as LifecycleState],
      count,
    }));
  }, [data]);

  const storageData = useMemo(() => {
    if (!data) return [];
    return data.enterprise.storage.byPurpose
      .map((item) => ({
        purpose: item.purpose
          .split("-")
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
          .join(" "),
        bytes: item.bytes,
      }))
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 6);
  }, [data]);

  if (loading) return <DashboardSkeleton />;

  if (error && !data) {
    return (
      <Box p={{ base: 4, md: 8 }} bg={pageBg} minH="100vh">
        <Alert status="error" borderRadius="lg" alignItems="start">
          <AlertIcon />
          <Box>
            <AlertTitle>Dashboard failed to load</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
            <Button mt={4} leftIcon={<RefreshCw size={16} />} onClick={() => fetchDashboard()}>
              Retry
            </Button>
          </Box>
        </Alert>
      </Box>
    );
  }

  const enterprise = data?.enterprise;

  return (
    <Box bg={pageBg} minH="100vh">
      <Box p={{ base: 4, md: 8 }}>
        <VStack align="stretch" spacing={6}>
          <Flex justify="space-between" align={{ base: "start", md: "center" }} gap={4} direction={{ base: "column", md: "row" }}>
            <Box>
              <HStack spacing={3} mb={2}>
                <Badge colorScheme="blue" borderRadius="full" px={3} py={1}>
                  Enterprise CLM
                </Badge>
                <Text color={muted} fontSize="sm">
                  Real-time operations
                </Text>
              </HStack>
              <Heading size="lg">Certificate lifecycle command center</Heading>
              <Text color={muted} mt={2} maxW="760px">
                Monitor certificate issuance, review queues, verification health, storage usage, tenants, and user operations from live platform data.
              </Text>
            </Box>
            <HStack>
              <Button leftIcon={<UploadCloud size={16} />} colorScheme="blue" onClick={() => navigate("/admin/certificates")}>
                Review certificates
              </Button>
              <Button leftIcon={<RefreshCw size={16} />} variant="outline" isLoading={refreshing} onClick={() => fetchDashboard(true)}>
                Refresh
              </Button>
            </HStack>
          </Flex>

          <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)", xl: "repeat(4, 1fr)" }} gap={4}>
            <MetricCard
              icon={FileCheck2}
              label="Certificates"
              value={formatNumber(enterprise?.summary.certificates || 0)}
              help={`${formatNumber(enterprise?.summary.issuedCertificates || 0)} issued or verified`}
            />
            <MetricCard
              icon={Clock3}
              label="Pending work"
              value={formatNumber(enterprise?.summary.pendingReviews || 0)}
              help="Review and approval queue"
            />
            <MetricCard
              icon={ShieldCheck}
              label="Verification rate"
              value={`${enterprise?.summary.verificationRate || 0}%`}
              help={`${enterprise?.summary.revocationRate || 0}% revocation rate`}
            />
            <MetricCard
              icon={Database}
              label="Managed storage"
              value={formatBytes(enterprise?.summary.storageBytes || 0)}
              help={`${formatNumber(enterprise?.storage.objectCount || 0)} stored objects`}
            />
          </Grid>

          <Grid templateColumns={{ base: "1fr", xl: "1.45fr .8fr" }} gap={4}>
            <Card bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="lg">
              <CardHeader>
                <Flex justify="space-between" align="center">
                  <Box>
                    <Heading size="md">Issuance and verification trend</Heading>
                    <Text color={muted} fontSize="sm">
                      Submitted, issued, and verified certificates over the last six months.
                    </Text>
                  </Box>
                  <Icon as={BarChart3} color="blue.500" />
                </Flex>
              </CardHeader>
              <CardBody h="320px">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={enterprise?.monthly || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis dataKey="month" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip />
                    <Area type="monotone" dataKey="submitted" stroke="#718096" fill="#718096" fillOpacity={0.08} name="Submitted" />
                    <Area type="monotone" dataKey="issued" stroke="#3182ce" fill="#3182ce" fillOpacity={0.14} name="Issued" />
                    <Area type="monotone" dataKey="verified" stroke="#38a169" fill="#38a169" fillOpacity={0.16} name="Verified" />
                  </AreaChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>

            <Card bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="lg">
              <CardHeader>
                <Heading size="md">Lifecycle queue</Heading>
                <Text color={muted} fontSize="sm">
                  Certificates grouped by enterprise lifecycle state.
                </Text>
              </CardHeader>
              <CardBody>
                <VStack align="stretch" spacing={3}>
                  {(Object.keys(lifecycleLabels) as LifecycleState[]).map((state) => {
                    const StateIcon = lifecycleIcons[state];
                    return (
                      <Flex key={state} align="center" justify="space-between" border="1px solid" borderColor={borderColor} borderRadius="md" p={3}>
                        <HStack>
                          <Icon as={StateIcon} color={`${lifecycleColors[state]}.500`} />
                          <Text fontWeight="600">{lifecycleLabels[state]}</Text>
                        </HStack>
                        <Badge colorScheme={lifecycleColors[state]} borderRadius="full" px={3}>
                          {formatNumber(enterprise?.lifecycleCounts[state] || 0)}
                        </Badge>
                      </Flex>
                    );
                  })}
                </VStack>
              </CardBody>
            </Card>
          </Grid>

          <Grid templateColumns={{ base: "1fr", xl: "1fr 1fr" }} gap={4}>
            <Card bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="lg">
              <CardHeader>
                <Heading size="md">Storage by purpose</Heading>
                <Text color={muted} fontSize="sm">
                  Actual R2-backed object usage grouped by platform purpose.
                </Text>
              </CardHeader>
              <CardBody h="300px">
                {storageData.length ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={storageData} layout="vertical" margin={{ left: 32 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                      <XAxis type="number" tickFormatter={formatBytes} fontSize={12} />
                      <YAxis type="category" dataKey="purpose" fontSize={12} width={132} />
                      <Tooltip formatter={(value) => formatBytes(Number(value))} />
                      <Bar dataKey="bytes" fill="#3182ce" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <VStack h="100%" justify="center" color={muted}>
                    <Database />
                    <Text>No stored objects yet</Text>
                  </VStack>
                )}
              </CardBody>
            </Card>

            <Card bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="lg">
              <CardHeader>
                <Heading size="md">Tenant and access overview</Heading>
                <Text color={muted} fontSize="sm">
                  Current organizations, members, notifications, and program signals.
                </Text>
              </CardHeader>
              <CardBody>
                <Grid templateColumns={{ base: "1fr", md: "repeat(2, 1fr)" }} gap={3}>
                  <MetricCard icon={Building2} label="Organizations" value={formatNumber(enterprise?.summary.tenants || 0)} help={`${data?.houses.length || 0} active units`} />
                  <MetricCard icon={UsersRound} label="Users" value={formatNumber(enterprise?.summary.totalUsers || 0)} help={`${enterprise?.userCounts.admins || 0} admins, ${enterprise?.userCounts.faculty || 0} faculty`} />
                  <MetricCard icon={Activity} label="Programs" value={formatNumber(enterprise?.summary.events || 0)} help="Events and training programs" />
                  <MetricCard icon={CheckCircle2} label="Notifications" value={formatNumber(enterprise?.summary.activeNotifications || 0)} help="Active platform notices" />
                </Grid>
              </CardBody>
            </Card>
          </Grid>

          <Card bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="lg">
            <CardHeader>
              <Flex justify="space-between" align="center" gap={4}>
                <Box>
                  <Heading size="md">Recent certificate activity</Heading>
                  <Text color={muted} fontSize="sm">
                    Latest lifecycle changes and submissions across the platform.
                  </Text>
                </Box>
                <Button variant="outline" onClick={() => navigate("/admin/certificates")}>
                  Open registry
                </Button>
              </Flex>
            </CardHeader>
            <CardBody pt={0}>
              {enterprise?.recentActivity.length ? (
                <Box overflowX="auto">
                  <Table>
                    <Thead>
                      <Tr>
                        <Th>Certificate</Th>
                        <Th>Recipient</Th>
                        <Th>Organization</Th>
                        <Th>Lifecycle</Th>
                        <Th>Status</Th>
                        <Th>Updated</Th>
                      </Tr>
                    </Thead>
                    <Tbody>
                      {enterprise.recentActivity.map((item) => (
                        <Tr key={item.id} _hover={{ bg: rowHoverBg }}>
                          <Td fontWeight="600">{item.title}</Td>
                          <Td>{item.actor}</Td>
                          <Td>{item.organization}</Td>
                          <Td>
                            <Badge colorScheme={lifecycleColors[item.lifecycleState]} borderRadius="full">
                              {lifecycleLabels[item.lifecycleState]}
                            </Badge>
                          </Td>
                          <Td textTransform="capitalize">{item.status}</Td>
                          <Td color={muted}>{formatDate(item.occurredAt)}</Td>
                        </Tr>
                      ))}
                    </Tbody>
                  </Table>
                </Box>
              ) : (
                <VStack py={12} color={muted}>
                  <FileCheck2 />
                  <Text>No certificate activity yet</Text>
                </VStack>
              )}
            </CardBody>
          </Card>

          <Grid templateColumns={{ base: "1fr", md: "repeat(3, 1fr)" }} gap={4}>
            {lifecycleData.slice(0, 3).map((item) => (
              <GridItem key={item.state}>
                <Card bg={cardBg} border="1px solid" borderColor={borderColor} borderRadius="lg">
                  <CardBody>
                    <Text color={muted} fontSize="sm">
                      {item.state}
                    </Text>
                    <Heading size="lg">{formatNumber(item.count)}</Heading>
                  </CardBody>
                </Card>
              </GridItem>
            ))}
          </Grid>
        </VStack>
      </Box>
    </Box>
  );
}
