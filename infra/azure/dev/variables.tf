variable "subscription_id" {
  description = "Azure subscription ID"
  type        = string
}
variable "resource_group_name" {
  description = "Name of the Azure resource group"
  type        = string
}

variable "location" {
  description = "Azure deployment region"
  type        = string
}

variable "environment" {
  description = "Deployment environment"
  type        = string
}

variable "vnet_name" {
  description = "Azure virtual network name"
  type        = string
}

variable "vnet_address_space" {
  description = "VNet CIDR ranges"
  type        = list(string)
}

variable "subnet_name" {
  description = "Application subnet name"
  type        = string
}

variable "subnet_address_prefixes" {
  description = "Subnet CIDR ranges"
  type        = list(string)
}
variable "nsg_name" {
  description = "Network Security Group name"
  type        = string
}

variable "ssh_source_cidr" {
  description = "Trusted public IPv4 address for SSH"
  type        = string

  validation {
    condition = (
      can(cidrnetmask(var.ssh_source_cidr)) &&
      endswith(var.ssh_source_cidr, "/32")
    )

    error_message = "Enter a valid IPv4 address with /32."
  }
}
variable "public_ip_name" {
  description = "Name of the VM public IP"
  type        = string
}

variable "nic_name" {
  description = "Name of the VM network interface"
  type        = string
}
variable "vm_name" {
  description = "Ubuntu virtual machine name"
  type        = string
}

variable "vm_size" {
  description = "Azure VM size"
  type        = string
}

variable "admin_username" {
  description = "Linux administrator username"
  type        = string
}

variable "ssh_public_key_path" {
  description = "Path to SSH public key"
  type        = string
}
variable "acr_name" {
  description = "Name of Azure Container Registry"
  type        = string
}

variable "acr_sku" {
  description = "ACR pricing tier"
  type        = string
  default     = "Basic"
}

variable "website_dns_label" {
  type = string
}
variable "aks_name" {
  description = "Name of the AKS cluster"
  type        = string
}

variable "aks_dns_prefix" {
  description = "DNS prefix for the AKS API"
  type        = string
}

variable "aks_node_count" {
  description = "Number of AKS worker nodes"
  type        = number
  default     = 1
}

variable "aks_vm_size" {
  description = "VM size for AKS worker nodes"
  type        = string
}
variable "key_vault_name" {
  type = string
}
